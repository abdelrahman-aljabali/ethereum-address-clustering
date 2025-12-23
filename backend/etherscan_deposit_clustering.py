import csv
import time
import json
import os
from pathlib import Path
from tenacity import retry, stop_after_attempt, wait_exponential
import requests
from concurrent.futures import ThreadPoolExecutor, as_completed
from tqdm import tqdm
from functools import lru_cache
import threading

# Configuration
ETHERSCAN_API_KEY = os.getenv('ETHERSCAN_API_KEY')
if not ETHERSCAN_API_KEY:
    raise ValueError("ETHERSCAN_API_KEY environment variable not set. Please set it in your .env file.")

ETHERSCAN_API_URL = 'https://api.etherscan.io/v2/api'
ETHERSCAN_CHAIN_ID = '1'  # 1 = Ethereum Mainnet
CSV_FILE = 'collected_addresses.csv'
CACHE_DIR = Path('etherscan_cache')
CACHE_DIR.mkdir(exist_ok=True)
REQUEST_DELAY = 0.55
MAX_WORKERS = 1
MAX_RESULTS = 1000
CONTRACT_CHECK_WORKERS = 2  # Parallel workers for contract checking (safe for free API)

# Rate limiter to prevent API abuse
class RateLimiter:
    """Thread-safe rate limiter to ensure we don't exceed Etherscan API limits"""
    def __init__(self, calls_per_second=4):
        self.calls_per_second = calls_per_second
        self.min_interval = 1.0 / calls_per_second
        self.last_call = 0
        self.lock = threading.Lock()
    
    def wait(self):
        """Wait if necessary to respect rate limit"""
        with self.lock:
            elapsed = time.time() - self.last_call
            if elapsed < self.min_interval:
                time.sleep(self.min_interval - elapsed)
            self.last_call = time.time()

# Global rate limiter (max 4 calls/sec to stay safe under 5/sec limit)
rate_limiter = RateLimiter(calls_per_second=4)  

# Diese Funktion lädt Exchange-Adressen und deren Labels aus einer CSV-Datei.
# Sie öffnet die Datei, prüft die Spaltennamen (z.B. 'Address', 'Label', 'Exchange Name'),
# liest jede Zeile ein, wandelt die Adressen in Kleinbuchstaben um und speichert sie in einer Menge.
# Für jede Adresse wird außerdem ein Label (Name der Exchange oder Adresse selbst) gespeichert.
# Am Ende gibt sie die Menge aller Adressen und ein Dictionary mit Labels zurück.

def load_exchange_addresses(csv_file):
    """Load exchange addresses and their labels from CSV with robust error handling"""
    exchange_addresses = set()
    exchange_labels = dict()
    try:
        # Öffne die CSV-Datei und lese sie zeilenweise ein
        with open(csv_file, newline='', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            if not reader.fieldnames:
                raise ValueError("CSV file is empty or malformed")

            # Prüfe, wie die Spalten heißen
            address_column = 'Address' if 'Address' in reader.fieldnames else 'address'
            label_column = 'Label' if 'Label' in reader.fieldnames else None
            name_column = 'Exchange Name' if 'Exchange Name' in reader.fieldnames else None
            for row in reader:
                # Hole die Adresse aus der Zeile
                if address := row.get(address_column, '').strip():
                    address = address.lower()
                    exchange_addresses.add(address)
                    # Hole das Label oder den Namen, falls vorhanden
                    label = row.get(label_column, '').strip() if label_column else ''
                    name = row.get(name_column, '').strip() if name_column else ''
                    # Bevorzuge Label, dann Name, dann Adresse selbst
                    if label:
                        exchange_labels[address] = label
                    elif name:
                        exchange_labels[address] = name
                    else:
                        exchange_labels[address] = address
        print(f"Loaded {len(exchange_addresses)} exchange addresses")
        return exchange_addresses, exchange_labels

        
    except Exception as e:
        print(f"Failed to load CSV: {str(e)}")
        return set(), dict()

# Diese Funktion ruft Daten von der Etherscan-API ab.
# Sie baut die Anfrage mit den übergebenen Parametern und schickt sie an die API.
# Wenn die Antwort nicht wie erwartet ist oder ein Fehler auftritt, wird die Anfrage bis zu 3 Mal wiederholt (mit Wartezeit dazwischen).
# Sie prüft, ob die Antwort ein Dictionary ist und ob der Status stimmt.
# Bei Fehlern gibt sie eine Fehlermeldung aus und wirft eine Exception.

@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=4, max=10))
def fetch_etherscan_data(params):
    """Robust API fetcher with timeout and validation"""
    try:
        # Sende die Anfrage an die Etherscan-API
        response = requests.get(ETHERSCAN_API_URL, params=params, timeout=15)
        response.raise_for_status()
        data = response.json()
        
        # Prüfe, ob die Antwort ein Dictionary ist
        if not isinstance(data, dict):
            raise ValueError("Invalid API response format")
            
        # Prüfe, ob der Status stimmt oder keine Transaktionen gefunden wurden
        if data.get('status') != '1' and data.get('message') != 'No transactions found':
            # Mehr Details für Debugging ausgeben
            print(f"[Etherscan API Error] message: {data.get('message')}, result: {data.get('result')}, params: {params}")
            raise ValueError(data.get('message', 'Unknown API error'))
            
        return data
    except Exception as e:
        print(f"API request failed for {params.get('action')}: {str(e)}")
        raise


# Diese Funktion holt alle Transaktionen (normal und intern) für eine Adresse.
# Sie arbeitet mit Seiten (Pagination), weil Etherscan pro Anfrage maximal 1000 Ergebnisse liefert.
# Sie fragt so lange neue Seiten ab, bis weniger als 1000 Transaktionen zurückkommen oder das 10.000er-Limit erreicht ist.
# Alle Transaktionen werden in einer Liste gesammelt und am Ende zurückgegeben.
def get_all_transactions(address, action):
    """Get complete transaction history with pagination, respecting Etherscan's 10,000 result window limit"""
    all_txs = []
    page = 1
    # Baue die Parameter für die API-Anfrage
    params = {
        'module': 'account',
        'action': action,
        'address': address,
        'sort': 'asc',
        'apikey': ETHERSCAN_API_KEY,
        'chainid': ETHERSCAN_CHAIN_ID,
        'offset': MAX_RESULTS,
        'page': page
    }

    while True:
        # Prüfe, ob das 10.000er-Limit erreicht ist
        if page * MAX_RESULTS > 10000:
            print(f"Etherscan pagination limit reached for {address} ({action}), only partial data fetched.")
            break
        try:
            # Hole die Transaktionen für die aktuelle Seite
            data = fetch_etherscan_data(params)
            time.sleep(REQUEST_DELAY)
            
            if not (txs := data.get('result', [])):
                break
                
            all_txs.extend(txs)
            
            if len(txs) < MAX_RESULTS:
                break
                
            page += 1
            params['page'] = page
            
        except Exception as e:
            print(f"Stopping transaction fetch due to: {str(e)}")
            break

    return all_txs

# Diese Funktion prüft, ob eine Adresse ein Smart Contract ist.
# Sie fragt bei Etherscan nach dem Quellcode der Adresse.
# Wenn ein ContractName vorhanden ist, gilt die Adresse als Smart Contract.
# Die Ergebnisse werden zwischengespeichert (Cache), damit nicht mehrfach dieselbe Adresse geprüft wird.
# Bei Fehlern wird vorsichtshalber angenommen, dass es ein Contract ist.

@lru_cache(maxsize=2048)
def is_contract(address):
    """Check if an address is a smart contract by checking if it has bytecode.
    Thread-safe with rate limiting and retry logic for 429 errors."""
    
    max_retries = 3
    retry_count = 0
    
    while retry_count < max_retries:
        try:
            # Apply rate limiting before making API call
            rate_limiter.wait()
            
            # Use eth_getCode via Etherscan proxy API to check for bytecode
            # This works for ALL contracts (verified or not)
            params = {
                'module': 'proxy',
                'action': 'eth_getCode',
                'address': address,
                'tag': 'latest',
                'apikey': ETHERSCAN_API_KEY,
                'chainid': ETHERSCAN_CHAIN_ID
            }
            response = requests.get(ETHERSCAN_API_URL, params=params, timeout=15)
            
            # Handle rate limit errors (HTTP 429)
            if response.status_code == 429:
                retry_count += 1
                wait_time = 2 ** retry_count  # Exponential backoff: 2, 4, 8 seconds
                print(f"⚠️  Rate limited, waiting {wait_time}s before retry...")
                time.sleep(wait_time)
                continue
            
            response.raise_for_status()
            data = response.json()
            
            # If there's bytecode (anything beyond "0x"), it's a contract
            # EOA addresses will return "0x"
            # Contract addresses will return "0x" + bytecode
            bytecode = data.get('result', '0x')
            if bytecode and bytecode != '0x':
                return True
            return False
            
        except requests.exceptions.Timeout:
            retry_count += 1
            if retry_count >= max_retries:
                print(f"⚠️  Timeout checking {address[:8]}, assuming EOA (user wallet)")
                return False  # Fail safe: assume EOA to avoid data loss
            time.sleep(1)
            
        except Exception as e:
            print(f"Failed to check contract status for {address[:8]}: {str(e)[:50]}")
            # Im Zweifel als EOA behandeln (besser Daten behalten als verlieren)
            return False  # Assume EOA (user wallet) on error to avoid excluding real users
    
    # If we exhausted retries, assume EOA for safety (better to include than exclude)
    return False


# Diese Funktion prüft, ob eine Adresse extrem hohe Aktivität hat (z.B. Exchange/Service)
# Nutzt einen effizienten Ansatz: prüft nur die Anzahl der Transaktionen auf der ersten Seite
# und schätzt basierend auf der Zeitspanne, ob es sich um einen hochaktiven Service handelt.
@lru_cache(maxsize=2048)
def is_high_activity_address(address, activity_threshold=50000):
    """Check if an address has extremely high transaction activity (likely exchange/service).
    
    Args:
        address: Ethereum address to check
        activity_threshold: Number of transactions that indicates a service (default: 50,000)
    
    Returns:
        True if address is high-activity, False otherwise
    
    Strategy:
        We can't get total transaction count directly from Etherscan without fetching all pages.
        Instead, we use a smart heuristic:
        1. Fetch recent transactions (last page, descending order)
        2. Check how many transactions exist in recent blocks
        3. If very high recent activity → likely a service
        
        This is much faster than fetching all transactions.
    """
    try:
        rate_limiter.wait()
        
        # Fetch first page of transactions (most recent, descending)
        params = {
            'module': 'account',
            'action': 'txlist',
            'address': address,
            'startblock': 0,
            'endblock': 99999999,
            'page': 1,
            'offset': 100,  # Fetch 100 most recent transactions
            'sort': 'desc',  # Newest first
            'apikey': ETHERSCAN_API_KEY,
            'chainid': ETHERSCAN_CHAIN_ID
        }
        
        response = requests.get(ETHERSCAN_API_URL, params=params, timeout=15)
        
        if response.status_code == 200:
            data = response.json()
            
            if data.get('status') == '1' and data.get('result'):
                txs = data['result']
                
                if len(txs) == 0:
                    return False
                
                # If we got 100 transactions, there might be more
                # Check the time span of these 100 transactions
                if len(txs) >= 100:
                    oldest_tx = txs[-1]  # Last tx in descending order
                    newest_tx = txs[0]   # First tx in descending order
                    
                    oldest_time = int(oldest_tx.get('timeStamp', 0))
                    newest_time = int(newest_tx.get('timeStamp', 0))
                    
                    time_span_days = (newest_time - oldest_time) / 86400  # Convert to days
                    
                    # If 100 transactions happened in less than 7 days, 
                    # estimate total transactions and check if it exceeds threshold
                    if time_span_days > 0:
                        daily_tx_rate = 100 / time_span_days
                        
                        # If address processes >14 transactions per day on average,
                        # and has been doing this recently, it's likely a service
                        # 14 tx/day * 365 days = 5,110 tx/year
                        # 14 tx/day * 3650 days (10 years) = 51,100 tx total
                        if daily_tx_rate > 14:
                            # This is a high-volume address
                            # Now check if it's been around long enough to hit our threshold
                            # Fetch oldest transaction to estimate account age
                            params_oldest = {
                                'module': 'account',
                                'action': 'txlist',
                                'address': address,
                                'startblock': 0,
                                'endblock': 99999999,
                                'page': 1,
                                'offset': 1,
                                'sort': 'asc',  # Oldest first
                                'apikey': ETHERSCAN_API_KEY,
                                'chainid': ETHERSCAN_CHAIN_ID
                            }
                            
                            rate_limiter.wait()
                            response_oldest = requests.get(ETHERSCAN_API_URL, params=params_oldest, timeout=15)
                            
                            if response_oldest.status_code == 200:
                                data_oldest = response_oldest.json()
                                if data_oldest.get('status') == '1' and data_oldest.get('result'):
                                    first_tx = data_oldest['result'][0]
                                    first_time = int(first_tx.get('timeStamp', 0))
                                    
                                    account_age_days = (newest_time - first_time) / 86400
                                    
                                    # Estimate total transactions
                                    estimated_total_txs = daily_tx_rate * account_age_days
                                    
                                    if estimated_total_txs > activity_threshold:
                                        return True
                
                return False
            
        return False
        
    except Exception as e:
        # If check fails, assume it's not high-activity (conservative)
        # We'll still filter it if it's in the exchange list
        return False


# Diese Funktion holt alle ERC-20 Token-Transfers für eine Adresse.
# Optional kann nach einem bestimmten Token-Contract gefiltert werden.
# Es wird wie bei den ETH-Transaktionen paginiert und das 10.000er-Fenster beachtet.
def get_all_token_transfers(address, contract_address=None):
    """Get complete ERC-20 transfer history with pagination"""
    all_txs = []
    page = 1
    params = {
        'module': 'account',
        'action': 'tokentx',
        'address': address,
        'sort': 'asc',
        'apikey': ETHERSCAN_API_KEY,
        'chainid': ETHERSCAN_CHAIN_ID,
        'offset': MAX_RESULTS,
        'page': page
    }
    if contract_address:
        params['contractaddress'] = contract_address

    while True:
        # Prüfe, ob das 10.000er-Limit erreicht ist
        if page * MAX_RESULTS > 10000:
            print(f"Etherscan pagination limit reached for {address} (tokentx), only partial data fetched.")
            break
        try:
            # Hole die Transaktionen für die aktuelle Seite
            data = fetch_etherscan_data(params)
            time.sleep(REQUEST_DELAY)

            txs = data.get('result', [])
            if not txs:
                break

            all_txs.extend(txs)

            if len(txs) < MAX_RESULTS:
                break

            page += 1
            params['page'] = page

        except Exception as e:
            print(f"Stopping token transfer fetch due to: {str(e)}")
            break

    return all_txs





# Diese Funktion analysiert eine Deposit-Adresse, um mögliche Cluster zu finden – jetzt
# sowohl für ETH als auch für ERC-20 Token.
# - Überspringt Smart Contracts (außer sie sind als Exchange bekannt).
# - Holt alle ETH-Transaktionen (normal + intern) und zusätzlich alle ERC-20 Transfers.
# - Zählt EINZAHLUNGEN (to == deposit) von Nicht-Exchanges und nicht von sich selbst.
#   * ETH: wie bisher über alle ETH-Transaktionen (normal + intern), um Verhalten zu behalten.
#   * Token: über 'tokentx' (es gibt keine "internen" Token-Events auf Etherscan-API-Ebene).
# - Prüft, ob die Deposit-Adresse (ETH ODER Token) an eine bekannte Exchange weitergeleitet hat.
# - Bei > sender_threshold unterschiedlichen Einzahlern wird die Adresse als "Service" übersprungen.
# - Liefert ein Ergebnisobjekt mit rückwärtskompatiblen Feldern:
#     'related_users' & 'user_stats' bleiben erhalten (zeigen auch Token-Only-Sender mit ETH=0.0),
#   sowie optionale Token-Felder für spätere, reichere Ausgaben.
#
# Hinweis zur Rückwärtskompatibilität:
#   Dein bestehendes display_results() erwartet ETH-Felder. Damit es NICHT bricht,
#   werden Token-Only-Sender ebenfalls in 'related_users'/'user_stats' aufgenommen
#   (mit 'total_eth' = 0.0). Zusätzlich gibt es optionale Token-Felder für spätere Nutzung.

def analyze_deposit(deposit, exchange_set, sender_threshold=400):
    """Analyze deposit address for clustering with transaction metrics (ETH + ERC-20)"""
    # 0) Filter special system addresses (zero address, burn addresses)
    SYSTEM_ADDRESSES = {
        '0x0000000000000000000000000000000000000000',  # Zero address (minting/burning)
        '0x000000000000000000000000000000000000dead',  # Common burn address
    }
    if deposit.lower() in SYSTEM_ADDRESSES:
        print(f"⏩ Skipping system address {deposit}")
        return None
    
    # Überspringe Smart Contracts, außer sie sind als Exchange bekannt
    if deposit not in exchange_set and is_contract(deposit):
        print(f"⏩ Skipping contract address {deposit}")
        return None

    try:
        if not deposit:
            return None
        print(f"⌛ Analyzing deposit: {deposit[:8]}...", end='\r')

        # 1) ETH-Transaktionen laden (normal + intern, wie in deiner funktionierenden Version)
        normal_txs = get_all_transactions(deposit, 'txlist')
        internal_txs = get_all_transactions(deposit, 'txlistinternal')
        all_txs = normal_txs + internal_txs

        # 2) ERC-20 Transfers laden
        token_txs = get_all_token_transfers(deposit)

        # 3) High-Activity Filter (summe aller Events) – entspricht deiner Logik
        if len(all_txs) + len(token_txs) >= 10000:
            print(f"⏩ Skipping high-activity address {deposit} (>=10,000 events, likely a service)")
            return None

        # 4) EARLY CHECK: Count unique senders FIRST (fast, no calculations)
        #    This prevents wasting time on addresses with too many senders
        potential_senders = set()
        
        # System addresses to filter out (zero address, burn addresses)
        SYSTEM_ADDRESSES = {
            '0x0000000000000000000000000000000000000000',
            '0x000000000000000000000000000000000000dead',
        }
        
        # Quick loop: just collect sender addresses (no math or stats yet)
        for tx in all_txs:
            tx_from = (tx.get('from') or '').lower()
            tx_to = (tx.get('to') or '').lower()
            # Filter: skip exchanges, self-sends, and system addresses
            if (tx_to == deposit and 
                tx_from not in exchange_set and 
                tx_from != deposit and
                tx_from not in SYSTEM_ADDRESSES):
                potential_senders.add(tx_from)
        
        for tx in token_txs:
            tx_from = (tx.get('from') or '').lower()
            tx_to = (tx.get('to') or '').lower()
            # Filter: skip exchanges, self-sends, and system addresses
            if (tx_to == deposit and 
                tx_from not in exchange_set and 
                tx_from != deposit and
                tx_from not in SYSTEM_ADDRESSES):
                potential_senders.add(tx_from)
        
        # Early exit if too many unique senders (likely a service address)
        if len(potential_senders) > sender_threshold:
            print(f"⏩ Skipping {deposit[:8]} ({len(potential_senders)} unique senders > {sender_threshold} threshold)")
            return None

        # 5) VALIDATE SENDERS: Parallel batch check for contracts (Issue #2 & #4 fix)
        #    Check each UNIQUE sender ONCE using 2 parallel workers (safe for free API)
        #    This is 2x faster than sequential while staying under rate limits
        print(f"🔍 Validating {len(potential_senders)} unique senders...", end='\r')
        valid_senders = set()
        contract_count = 0
        high_activity_count = 0
        
        # Helper function to validate a single sender
        def validate_sender(sender_addr):
            # Check if it's a contract
            if is_contract(sender_addr):
                return ('contract', sender_addr)
            
            # Check if it's a high-activity address (likely unlisted exchange/service)
            # This catches exchanges not in our database
            if is_high_activity_address(sender_addr):
                return ('high_activity', sender_addr)
            
            return ('valid', sender_addr)
        
        # Use ThreadPoolExecutor with 2 workers for safe parallel checking
        with ThreadPoolExecutor(max_workers=CONTRACT_CHECK_WORKERS) as executor:
            # Submit all validations in parallel
            future_to_sender = {
                executor.submit(validate_sender, sender): sender 
                for sender in potential_senders
            }
            
            # Collect results as they complete
            for future in as_completed(future_to_sender):
                sender = future_to_sender[future]
                try:
                    result_type, result_addr = future.result()
                    if result_type == 'valid':
                        valid_senders.add(result_addr)
                    elif result_type == 'contract':
                        contract_count += 1
                    elif result_type == 'high_activity':
                        high_activity_count += 1
                except Exception as e:
                    # If check fails, assume contract for safety
                    print(f"⚠️  Error checking {sender[:8]}: {str(e)[:30]}")
                    contract_count += 1
        
        # If all senders were filtered out, skip this deposit
        if not valid_senders:
            print(f"⏩ Skipping {deposit[:8]} (all senders are contracts/services)".ljust(80))
            return None
        
        filtered_total = contract_count + high_activity_count
        print(f"✅ Found {len(valid_senders)} valid senders (filtered {filtered_total}: {contract_count} contracts, {high_activity_count} high-activity)".ljust(80))

        # 6) EINZAHLER sammeln - Detailed stats (only for VALID senders)
        #    ETH-Einzahler (wie zuvor: aus allen ETH-Txs, nicht nur normal)
        sender_stats_eth = {}
        for tx in all_txs:
            tx_from = (tx.get('from') or '').lower()
            tx_to   = (tx.get('to') or '').lower()
            
            # Skip if not sending to deposit, or is exchange, or self-transfer
            if tx_to != deposit or tx_from in exchange_set or tx_from == deposit:
                continue
            
            # ✅ NEW: Only process transactions from VALID senders (non-contracts)
            if tx_from not in valid_senders:
                continue
            try:
                v_wei = int(tx.get('value', '0'))
            except Exception:
                v_wei = 0
            if v_wei <= 0:
                continue
            value_eth = v_wei / 10**18
            if tx_from not in sender_stats_eth:
                sender_stats_eth[tx_from] = {'count': 0, 'total_eth': 0.0}
            sender_stats_eth[tx_from]['count']     += 1
            sender_stats_eth[tx_from]['total_eth'] += value_eth

        #    Token-Einzahler (nur 'tokentx')
        #    Struktur: {sender: {'count': int, 'tokens': {contract: {'symbol': str, 'amount': float}}}}
        sender_stats_token = {}
        for tx in token_txs:
            tx_from = (tx.get('from') or '').lower()
            tx_to   = (tx.get('to')   or '').lower()
            
            # Skip if not sending to deposit, or is exchange, or self-transfer
            if tx_to != deposit or tx_from in exchange_set or tx_from == deposit:
                continue
            
            # ✅ NEW: Only process transactions from VALID senders (non-contracts)
            if tx_from not in valid_senders:
                continue
            
            # Get contract address first - must be valid ERC-20 contract
            contract = (tx.get('contractAddress') or '').lower()
            if not contract or contract == '0x0000000000000000000000000000000000000000':
                continue  # Skip invalid contract addresses
            
            try:
                decimals = int(tx.get('tokenDecimal', '18') or 18)
                raw      = int(tx.get('value', '0') or '0')
            except Exception:
                continue
            if raw <= 0:
                continue
            amount   = raw / (10 ** decimals)
            symbol   = (tx.get('tokenSymbol')    or '').upper().strip()
            
            # Skip if symbol is empty or invalid
            # Note: Some tokens might legitimately have "ETH" as symbol (rare), but we only process if contract is valid
            if not symbol or symbol == '':
                continue

            if tx_from not in sender_stats_token:
                sender_stats_token[tx_from] = {'count': 0, 'tokens': {}}
            sender_stats_token[tx_from]['count'] += 1
            tok_entry = sender_stats_token[tx_from]['tokens'].setdefault(
                contract, {'symbol': symbol, 'amount': 0.0}
            )
            tok_entry['amount'] += amount

        # 7) Merge all senders (these are now all validated non-contract users)
        unique_senders = set(sender_stats_eth.keys()) | set(sender_stats_token.keys())

        # 8) Weiterleitung zu einer Exchange prüfen
        #    ETH-Out: (normal + intern)
        forwarded_to_exchange_eth = None
        for tx in all_txs:
            tx_from = (tx.get('from') or '').lower()
            tx_to   = (tx.get('to')   or '').lower()
            if tx_from == deposit and tx_to in exchange_set:
                forwarded_to_exchange_eth = tx_to
                break

        #    Token-Out: (tokentx)
        forwarded_to_exchange_token = None
        for tx in token_txs:
            tx_from = (tx.get('from') or '').lower()
            tx_to   = (tx.get('to')   or '').lower()
            # Nur echte Outflows (from == deposit) zur Exchange werten
            if tx_from == deposit and tx_to in exchange_set:
                forwarded_to_exchange_token = tx_to
                break

        # Behalte das Verhalten: Es reicht, wenn EINE der beiden Arten (ETH/Token) eine Weiterleitung zeigt
        forwarded_to_exchange = forwarded_to_exchange_eth or forwarded_to_exchange_token

        # 9) Cluster-Bedingung: Weiterleitung vorhanden UND mehr als 1 Einzahler
        if forwarded_to_exchange and len(unique_senders) > 1:
            print(f"Found cluster at {deposit}".ljust(40))

            # Rückwärtskompatibler Merge für 'user_stats'/'related_users'
            # -> Token-Only-Sender tauchen mit ETH=0.0 auf, 'count' = ETH_count + Token_count
            merged_stats = {}
            for addr in unique_senders:
                eth_part   = sender_stats_eth.get(addr,   {'count': 0, 'total_eth': 0.0})
                token_part = sender_stats_token.get(addr, {'count': 0, 'tokens': {}})
                
                # Process all tokens for this user
                all_tokens = []
                top_token = None
                if token_part.get('tokens'):
                    tokens_dict = token_part['tokens']
                    # Convert to list and sort by amount (descending)
                    # Filter out invalid entries (empty contract, empty symbol)
                    all_tokens = [
                        {
                            'symbol': info.get('symbol', 'UNKNOWN'),
                            'amount': info.get('amount', 0.0),
                            'contract': contract_addr
                        }
                        for contract_addr, info in tokens_dict.items()
                        if contract_addr and contract_addr != '0x0000000000000000000000000000000000000000'
                        and info.get('symbol') and info.get('symbol', '').strip() != ''
                    ]
                    # Sort by amount descending
                    all_tokens.sort(key=lambda x: x['amount'], reverse=True)
                    # Top token is the first one (highest amount)
                    if all_tokens:
                        top_token = {
                            'symbol': all_tokens[0]['symbol'],
                            'amount': all_tokens[0]['amount']
                        }
                
                merged_stats[addr] = {
                    'count'     : eth_part.get('count', 0) + token_part.get('count', 0),
                    'total_eth' : eth_part.get('total_eth', 0.0),  # ETH-Summe bleibt korrekt
                    'token_count': token_part.get('count', 0),  # Number of token transactions
                    'top_token': top_token,  # Top token info: {symbol, amount} (for backward compatibility)
                    'all_tokens': all_tokens  # All tokens sorted by amount: [{symbol, amount, contract}, ...]
                }

            # Sortierung wie gehabt: nach Transaktionsanzahl absteigend
            sorted_senders = sorted(
                merged_stats.items(), key=lambda x: x[1]['count'], reverse=True
            )

            # Ergebnisobjekt: alte Felder + optionale Token-Felder (brechen nichts)
            result = {
                'deposit'       : deposit,
                'exchange'      : forwarded_to_exchange,
                'related_users' : [addr for addr, _ in sorted_senders],
                'user_stats'    : merged_stats,           # kompatibel zu deiner Anzeige (ETH-Spalte bleibt ETH)
                'cluster_size'  : len(unique_senders),
                # optionale Token-Felder (für zukünftige angereicherte Darstellung)
                'user_stats_token'      : sender_stats_token if sender_stats_token else None,
                'forwarded_via'         : 'eth' if forwarded_to_exchange_eth else ('erc20' if forwarded_to_exchange_token else None)
            }
            return result

    except Exception as e:
        print(f"Failed to analyze {deposit[:8]}: {str(e)[:50]}".ljust(40))
    return None



# Diese Funktion sucht für eine Nutzeradresse nach möglichen Clustern.
# Sie holt alle Transaktionen der Nutzeradresse und extrahiert alle Adressen, an die der Nutzer Geld geschickt hat (Deposits).
# Für jede dieser Deposit-Adressen wird (ggf. parallel) geprüft, ob sie ein Cluster bildet (siehe analyze_deposit).
# Das Ganze läuft mit Fortschrittsbalken, damit man sieht, wie weit die Analyse ist.
# Am Ende werden alle gefundenen Cluster nach Größe sortiert zurückgegeben.

def cluster_addresses(user_address, exchange_addresses):
    """Parallel clustering engine with progress tracking (new heuristic)"""
    user_address = user_address.lower()
    print(f"\nAnalyzing {user_address}")

    # Hole alle Transaktionen der Nutzeradresse
    print("Fetching transactions...")
    normal_txs = get_all_transactions(user_address, 'txlist')
    internal_txs = get_all_transactions(user_address, 'txlistinternal')
    all_txs = normal_txs + internal_txs

    if not all_txs:
        print("No transactions found for this address")
        return []

    print(f"Found {len(all_txs)} total transactions")

    # Extrahiere alle Adressen, an die der Nutzer Geld geschickt hat
    deposit_addresses = {
        tx['to'].lower()
        for tx in all_txs
        if tx.get('from', '').lower() == user_address and tx.get('to')
    }

    if not deposit_addresses:
        print("No deposit addresses found")
        return []

    print(f"Found {len(deposit_addresses)} deposit addresses to analyze")

    clusters = []
    exchange_set = set(exchange_addresses)

    def analyze_with_progress(deposit, exchange_set):
        # Wrapper, damit der Fortschrittsbalken auch bei übersprungenen Adressen weiterläuft
        return analyze_deposit(deposit, exchange_set)

    # Analysiere alle Deposit-Adressen (ggf. parallel, je nach MAX_WORKERS)
    print("Starting deposit analysis...")
    start_time = time.time()
    processed_count = 0
    total_deposits = len(deposit_addresses)
    
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
        futures = {
            executor.submit(
                analyze_with_progress,
                deposit,
                exchange_set
            ): deposit for deposit in deposit_addresses
        }
        
        # Process futures as they complete (no tqdm bar for Docker compatibility)
        for future in as_completed(futures):
            processed_count += 1
            
            if result := future.result():
                clusters.append(result)
            
            # Print progress every 10 deposits or at milestones (25%, 50%, 75%, 100%)
            should_print = (
                processed_count % 10 == 0 or
                processed_count == total_deposits or
                processed_count == total_deposits // 4 or
                processed_count == total_deposits // 2 or
                processed_count == (3 * total_deposits) // 4
            )
            
            if should_print:
                elapsed = time.time() - start_time
                percent = (processed_count / total_deposits) * 100
                avg_time = elapsed / processed_count
                eta_seconds = avg_time * (total_deposits - processed_count)
                
                # Format time nicely
                elapsed_min = int(elapsed // 60)
                elapsed_sec = int(elapsed % 60)
                eta_min = int(eta_seconds // 60)
                eta_sec = int(eta_seconds % 60)
                
                print(f"📊 Progress: {processed_count}/{total_deposits} ({percent:.1f}%) | "
                      f"Clusters found: {len(clusters)} | "
                      f"Time: {elapsed_min}m {elapsed_sec}s | "
                      f"ETA: ~{eta_min}m {eta_sec}s")

    # Print final summary
    total_time = time.time() - start_time
    total_min = int(total_time // 60)
    total_sec = int(total_time % 60)
    print(f"\n✅ Analysis complete! Processed {total_deposits} deposits in {total_min}m {total_sec}s")
    print(f"🎯 Found {len(clusters)} clusters")
    
    if not clusters:
        print("No clusters identified")
        return []

    # Sortiere die Cluster nach Größe (absteigend)
    return sorted(clusters, key=lambda x: x['cluster_size'], reverse=True)



# Diese Funktion zeigt die gefundenen Cluster übersichtlich an.
# Neu: Wenn Token-Informationen vorhanden sind (user_stats_token), werden pro Sender
#      zusätzlich der "Top Token" (Symbol & Menge) angezeigt. Die ETH-Ausgabe bleibt
#      unverändert/rückwärtskompatibel.
# - Exchange-Label wird robust ermittelt (auch wenn exchange_labels=None ist).
# - Zeigt optional, ob die Weiterleitung via ETH oder ERC-20 erkannt wurde (forwarded_via).

def display_results(clusters, exchange_labels=None):
    """Professional results presentation with full addresses, ETH metrics, and optional token metrics"""
    if not clusters:
        print("\n💡 No deposit clusters found")
        return

    print(f"\n🎯 Found {len(clusters)} clusters (showing top 10)")
    print("═" * 60)

    for i, cluster in enumerate(clusters[:10], 1):
        deposit  = cluster.get('deposit')
        exchange = cluster.get('exchange')
        fwd_via  = cluster.get('forwarded_via')  # 'eth' | 'erc20' | None

        print(f"\nCluster #{i} (Size: {cluster.get('cluster_size')})")
        print(f"📍 Deposit: {deposit}")

        # Exchange-Label sicher ermitteln (falls exchange_labels=None -> fallback auf Adresse)
        if exchange:
            label = exchange_labels.get(exchange.lower(), exchange) if exchange_labels else exchange
            print(f"🏦 Exchange: {label} ({exchange})")

        # Optional: zeigen, wodurch die Weiterleitung erkannt wurde
        if fwd_via in ('eth', 'erc20'):
            via_txt = 'ETH' if fwd_via == 'eth' else 'ERC-20'
            print(f"🧭 Forwarded via: {via_txt}")

        # ETH-Teil (wie bisher): Adressen + Transaktionen + gesamte ETH-Menge
        print("\n👥 Related addresses (Transactions | Total ETH" +
              ( " | Top Token" if cluster.get('user_stats_token') else "" ) +
              "):")

        related_users = cluster.get('related_users', []) or []
        user_stats    = cluster.get('user_stats', {}) or {}
        user_stats_token = cluster.get('user_stats_token')  # kann None sein

        # Zeige bis zu 10 Adressen mit voller Länge an
        for j, addr in enumerate(related_users[:10], 1):
            stats = user_stats.get(addr, {'count': 0, 'total_eth': 0.0})
            line  = (f"  {j}. {addr} "
                     f"| Tx: {stats.get('count', 0)} "
                     f"| ETH: {stats.get('total_eth', 0.0):.4f}")

            # Optionaler Token-Teil: Top-Token pro Sender (nach Menge)
            if user_stats_token:
                tok_meta = (user_stats_token.get(addr, {}) or {}).get('tokens', {}) or {}
                if tok_meta:
                    # Wähle das Token mit der größten Menge
                    top_ca, top_info = max(
                        tok_meta.items(),
                        key=lambda kv: (kv[1] or {}).get('amount', 0.0)
                    )
                    sym = (top_info or {}).get('symbol', '?')
                    amt = (top_info or {}).get('amount', 0.0)
                    line += f" | {sym}: {amt:.4f}"

            print(line)

        if len(related_users) > 10:
            print(f"  ... and {len(related_users) - 10} more")

        print("─" * 40)




    # Findet alle gespeicherten Adressen, die Gelder an die Zieladresse gesendet haben.
    # Args:
    #    target_address: Die zu analysierende Ethereum-Adresse
    #    exchange_addresses: Liste der bekannten Exchange-Adressen
    #    exchange_labels: Optionales Dictionary mit Labels für die Adressen
    # Returns:
    #    Dictionary mit Funding-Quellen und Metadaten
    

def find_funding_sources(target_address, exchange_addresses, exchange_labels=None):
    import datetime

    target_address = target_address.lower()
    exchange_set = {addr.lower() for addr in exchange_addresses}
    funding_sources = {}
    
    # System addresses to filter out
    SYSTEM_ADDRESSES = {
        '0x0000000000000000000000000000000000000000',
        '0x000000000000000000000000000000000000dead',
    }

    print(f"\nAnalysiere Funding-Quellen für: {target_address}")

    # Alle Transaktionen abrufen (normal und intern)
    print("Lade Transaktionen...")
    normal_txs = get_all_transactions(target_address, 'txlist')
    internal_txs = get_all_transactions(target_address, 'txlistinternal')
    all_txs = normal_txs + internal_txs

    if not all_txs:
        print("Keine Transaktionen für diese Adresse gefunden")
        return {}

    print(f"{len(all_txs)} Transaktionen gefunden (normal + intern)")

    # Analysiere jede Transaktion
    for tx in all_txs:
        tx_from = tx.get('from', '').lower()
        tx_to = tx.get('to', '').lower()

        # Filter: skip system addresses
        if tx_to == target_address and tx_from in exchange_set and tx_from not in SYSTEM_ADDRESSES:
            label = exchange_labels.get(tx_from, tx_from) if exchange_labels else tx_from
            value_eth = int(tx.get('value', 0)) / 1e18
            timestamp = int(tx.get('timeStamp', 0))
            dt = datetime.datetime.fromtimestamp(timestamp)

            if tx_from not in funding_sources:
                funding_sources[tx_from] = {
                    'label': label,
                    'count': 0,
                    'values': [],
                    'timestamps': [],
                    'first_seen': timestamp,
                    'last_seen': timestamp
                }

            funding_sources[tx_from]['count'] += 1
            funding_sources[tx_from]['values'].append(value_eth)
            funding_sources[tx_from]['timestamps'].append(dt)

            if timestamp < funding_sources[tx_from]['first_seen']:
                funding_sources[tx_from]['first_seen'] = timestamp
            if timestamp > funding_sources[tx_from]['last_seen']:
                funding_sources[tx_from]['last_seen'] = timestamp

    return funding_sources


def get_activity_bar(timestamps, slots=12):
    if not timestamps:
        return "| " + " " * slots + " |"

    timestamps = sorted(timestamps)
    start = timestamps[0]
    end = timestamps[-1]

    if start == end:
        return "| " + "■".ljust(slots) + " |"

    total_seconds = (end - start).total_seconds()
    bucket_size = total_seconds / slots
    buckets = [0] * slots

    for ts in timestamps:
        index = int((ts - start).total_seconds() / bucket_size)
        index = min(index, slots - 1)
        buckets[index] += 1

    return "| " + ''.join("■" if count else ' ' for count in buckets) + " |"





#    Zeigt die gefundenen Funding-Quellen in lesbarem Format an.
#    Args:
#     funding_sources: Dictionary mit den Funding-Quellen

def display_funding_sources(funding_sources):
    if not funding_sources:
        print("\n💡 Keine Funding-Quellen aus bekannten Adressen gefunden")
        return

    print("\n🎯 Gefundene Funding-Quellen:")
    print("═" * 60)

    # Sort by address to have consistent output order
    sorted_items = sorted(funding_sources.items(), key=lambda item: item[0])

    seen_addresses = set()

    for i, (addr, data) in enumerate(sorted_items, 1):
        # Skip duplicates if any
        if addr in seen_addresses:
            continue
        seen_addresses.add(addr)

        print(f"\n{i}. {data['label']} ({addr})")
        print(f"   Transaktionen: {data['count']}")

        if data['first_seen'] != 'unbekannt':
            print(f"   Erstmals gesehen: {time.strftime('%d.%m.%Y', time.localtime(int(data['first_seen'])))}")
        if data['last_seen'] != 'unbekannt':
            print(f"   Zuletzt gesehen: {time.strftime('%d.%m.%Y', time.localtime(int(data['last_seen'])))}")

        if data.get('values'):
            total_amount = sum(data['values'])
            avg_amount = total_amount / len(data['values'])
            print(f"   Ø Betrag: {avg_amount:.4f} ETH")
            print(f"   Total Betrag: {total_amount:.4f} ETH")

        if len(data.get('timestamps', [])) > 1:
            time_spread = (max(data['timestamps']) - min(data['timestamps'])).days
        else:
            time_spread = 0
        print(f"   Zeitspanne: {time_spread} Tage")

        print(f"   Aktivität: {get_activity_bar(data['timestamps'])}")




def main():
    """
    Hauptfunktion des Programms mit erweitertem Menü für Forward/Backward-Clustering.
    """
    print("\n" + "═" * 60)
    print("Ethereum Cluster-Analyse Tool".center(60))
    print("═" * 60 + "\n")
    print("Lade Exchange-Adressen...")
    exchange_addresses, exchange_labels = load_exchange_addresses(CSV_FILE)
    if not exchange_addresses:
        print("Fehler: Keine Exchange-Adressen geladen. CSV-Datei prüfen.")
        return
    
    while True:
        print("\nAnalyse-Modus wählen:")
        print("1. Forward-Clustering (User - Deposit Address - Exchnage Wallet)")
        print("2. Backward-Clustering (Geldquellen finden)")
        print("3. Beenden")
        mode = input("> ").strip()

        if mode == '3' or mode.lower() in ('quit', 'exit', 'beenden'):
            print("\nSitzung beendet")
            break

        address = input("\nEthereum-Adresse eingeben: ").strip().lower()
        if not address.startswith('0x') or len(address) != 42:
            print("Ungültiges Ethereum-Adressformat")
            continue

        print("\n" + "─" * 60)
        start_time = time.time()

        if mode == '1':
            # Forward-Clustering (Originalfunktionalität)
            clusters = cluster_addresses(address, exchange_addresses)
            display_results(clusters, exchange_labels)
        elif mode == '2':
            # Backward-Clustering (Neue Funktionalität)
            funding_sources = find_funding_sources(address, exchange_addresses, exchange_labels)
            display_funding_sources(funding_sources)

        else:
            print("Ungültige Modus-Auswahl")
            continue

        elapsed = time.time() - start_time
        print(f"\nAnalyse abgeschlossen in {elapsed:.2f} Sekunden ({elapsed/60:.2f} Minuten)")
        print("─" * 60)

if __name__ == '__main__':
    main()
