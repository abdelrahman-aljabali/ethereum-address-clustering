# Complete Code Flow: User Input to Results

**Project:** FlowSphere - Deposit Clustering Analysis  
**Document:** Complete end-to-end code flow documentation  
**Last Updated:** December 2025

---

## 📋 Table of Contents

1. [Overview](#overview)
2. [Phase 1: Frontend - User Input](#phase-1-frontend--user-input)
3. [Phase 2: Frontend API Call](#phase-2-frontend-api-call)
4. [Phase 3: Backend API - Entry Point](#phase-3-backend-api--entry-point)
5. [Phase 4: EOA Analysis - Forward Clustering](#phase-4-eoa-analysis--forward-clustering)
6. [Phase 5: Main Clustering Engine](#phase-5-main-clustering-engine)
7. [Phase 6: Analyze Individual Deposit](#phase-6-analyze-individual-deposit)
8. [Phase 7: Results Processing](#phase-7-results-processing)
9. [Phase 8: Frontend Display](#phase-8-frontend-display)
10. [Summary Flow Diagram](#summary-flow-diagram)
11. [Key Functions](#key-functions)
12. [Performance Notes](#performance-notes)

---

## 🎯 Overview

This document traces the complete code flow from when a user enters an Ethereum address in the frontend to when the clustering results are displayed. The system performs forward clustering analysis to identify deposit addresses and related users.

---

## Phase 1: Frontend - User Input

**File:** `frontend/src/components/Hero.tsx`

### Steps:

1. **User enters address** in input field
2. **User clicks "Explore" button**
3. **Frontend validates address format** (line 63):
   ```typescript
   if (!isValidAddress(address)) {
     // Show error toast
   }
   ```
4. **Frontend calls API** (line 86):
   ```typescript
   const result = await analyzeAddress(address, 'both');
   ```

---

## Phase 2: Frontend API Call

**File:** `frontend/src/services/api.ts`

### Steps:

1. **Creates 30-minute timeout** (line 110)
   ```typescript
   const timeoutId = setTimeout(() => controller.abort(), 30 * 60 * 1000);
   ```

2. **Sends POST request to backend**:
   ```typescript
   POST http://localhost:5001/api/analyze
   Body: { 
     address: "0x...", 
     analysis_type: "both" 
   }
   ```

3. **Waits for response** (up to 30 minutes)

---

## Phase 3: Backend API - Entry Point

**File:** `backend/api/app.py`

### Step 1: Startup (Lines 32-35)

- **Loads exchange addresses from CSV** (once at startup)
- **Initializes `AddressDetector` service**

```python
exchange_addresses, exchange_labels = clustering.load_exchange_addresses(CSV_FILE)
detector = AddressDetector(ETHERSCAN_API_KEY, CHAIN_ID)
```

### Step 2: Request Received (Line 69-127)

```python
@app.route('/api/analyze', methods=['POST'])
def analyze_address():
```

### Step 3: Address Type Detection (Line 89)

```python
detection = detector.detect_address_type(address)
```

- Checks if address is **EOA**, **contract**, or **token contract**
- Uses Etherscan API to check bytecode

### Step 4: Route to Analyzer (Line 105-121)

- **If EOA** → calls `analyze_eoa()` (Line 108)
- **If token contract** → returns "coming soon"
- **If other contract** → returns "not implemented"

---

## Phase 4: EOA Analysis - Forward Clustering

**File:** `backend/api/app.py` → `analyze_eoa()` (Line 130)

### Step 1: Call Clustering Function (Line 140)

```python
forward_clusters = clustering.cluster_addresses(address, exchange_addresses)
```

---

## Phase 5: Main Clustering Engine

**File:** `backend/etherscan_deposit_clustering.py`

**Function:** `cluster_addresses()` (Line 674)

### Step 1: Fetch User's Transactions (Lines 681-683)

```python
normal_txs = get_all_transactions(user_address, 'txlist')
internal_txs = get_all_transactions(user_address, 'txlistinternal')
all_txs = normal_txs + internal_txs
```

- Calls Etherscan API to get all transactions
- Paginates through results (max 10,000 per call)
- Combines normal + internal transactions

### Step 2: Extract Deposit Addresses (Lines 692-696)

```python
deposit_addresses = {
    tx['to'].lower()
    for tx in all_txs
    if tx.get('from', '').lower() == user_address and tx.get('to')
}
```

- Finds all addresses the user sent money to
- These are potential deposit addresses

### Step 3: Analyze Each Deposit (Lines 717-757)

- Uses `ThreadPoolExecutor` (currently 1 worker = sequential)
- For each deposit address, calls `analyze_deposit()`
- Shows progress updates every 10 deposits

---

## Phase 6: Analyze Individual Deposit

**File:** `backend/etherscan_deposit_clustering.py`

**Function:** `analyze_deposit()` (Line 421)

### Step 1: Filter System Addresses (Lines 424-430)

- Skips zero address, burn addresses

```python
SYSTEM_ADDRESSES = {
    '0x0000000000000000000000000000000000000000',
    '0x000000000000000000000000000000000000dead',
}
if deposit.lower() in SYSTEM_ADDRESSES:
    return None
```

### Step 2: Filter Contracts (Lines 433-435)

- Skips if deposit is a contract (unless it's a known exchange)

```python
if deposit not in exchange_set and is_contract(deposit):
    return None
```

### Step 3: Fetch Deposit Transactions (Lines 443-448)

```python
normal_txs = get_all_transactions(deposit, 'txlist')
internal_txs = get_all_transactions(deposit, 'txlistinternal')
token_txs = get_all_token_transfers(deposit)
```

- Gets all ETH transactions (normal + internal)
- Gets all ERC-20 token transfers

### Step 4: Filter High-Activity (Lines 451-453)

- Skips if >10,000 total events (likely a service)

```python
if len(all_txs) + len(token_txs) >= 10000:
    return None
```

### Step 5: Count Potential Senders (Lines 455-484)

- Quick loop to collect unique sender addresses
- Filters out exchanges, self-sends, system addresses

```python
potential_senders = set()
for tx in all_txs:
    if (tx_to == deposit and 
        tx_from not in exchange_set and 
        tx_from != deposit and
        tx_from not in SYSTEM_ADDRESSES):
        potential_senders.add(tx_from)
```

### Step 6: Early Exit Check (Lines 487-489)

- If >400 unique senders → skip (likely a service)

```python
if len(potential_senders) > sender_threshold:
    return None
```

### Step 7: Validate Senders (Lines 491-542)

- **Parallel validation with 2 workers:**
  - Check if sender is a contract
  - Check if sender is high-activity
- Filters out contracts and high-activity addresses
- Keeps only valid EOA wallets

```python
with ThreadPoolExecutor(max_workers=CONTRACT_CHECK_WORKERS) as executor:
    # Validate each sender in parallel
    for sender in potential_senders:
        if is_contract(sender):
            # Filter out
        elif is_high_activity_address(sender):
            # Filter out
        else:
            valid_senders.add(sender)
```

### Step 8: Collect Detailed Stats (Lines 544-601)

- For each valid sender, calculate:
  - **ETH Transactions:**
    - Transaction count
    - Total ETH sent
  - **Token Transactions:**
    - Token transfer count
    - Token amounts and symbols
    - Top token (highest amount)

```python
# ETH Stats Collection
for tx in all_txs:
    if tx_from in valid_senders:
        sender_stats_eth[tx_from]['count'] += 1
        sender_stats_eth[tx_from]['total_eth'] += value_eth

# Token Stats Collection
for tx in token_txs:
    if tx_from in valid_senders:
        sender_stats_token[tx_from]['count'] += 1
        # Track token symbol and amount
        sender_stats_token[tx_from]['tokens'][contract] = {
            'symbol': symbol,
            'amount': amount
        }
```

### Step 9: Check Exchange Forwarding (Lines 606-627)

- Checks if deposit forwards to a known exchange
- Looks for ETH or token transfers to exchange addresses

```python
for tx in all_txs:
    if tx_from == deposit and tx_to in exchange_set:
        forwarded_to_exchange = tx_to
        break
```

### Step 10: Merge Stats and Create Cluster (Lines 633-690)

- **Merges ETH and token statistics** for each sender
- **Collects all tokens** and sorts by amount (descending)
- **Identifies top token** (highest amount) for each user
- **Filters invalid tokens** (empty symbols, zero addresses)
- **If forwards to exchange AND has >1 valid sender** → cluster found
- Returns cluster data structure with complete token information

```python
# Merge ETH and token stats
merged_stats = {}
for addr in unique_senders:
    eth_part = sender_stats_eth.get(addr, {'count': 0, 'total_eth': 0.0})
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
        'count': eth_part['count'] + token_part['count'],
        'total_eth': eth_part['total_eth'],
        'token_count': token_part['count'],
        'top_token': top_token,        # Top token: {symbol, amount}
        'all_tokens': all_tokens       # All tokens sorted: [{symbol, amount, contract}, ...]
    }

if forwarded_to_exchange and len(unique_senders) > 1:
    return {
        'deposit': deposit,
        'exchange': forwarded_to_exchange,
        'related_users': sorted_senders,
        'user_stats': merged_stats,  # Includes complete token info
        'cluster_size': len(unique_senders),
        ...
    }
```

---

## Phase 7: Results Processing

**File:** `backend/api/app.py`

### Step 1: Transform Clusters (Line 166)

```python
transform_clusters_for_frontend(forward_clusters, exchange_labels)
```

- Converts internal format to frontend-friendly format
- Adds exchange labels, formats numbers
- **Includes complete token information** for each user:
  - `token_count`: Number of token transactions
  - `top_token`: Object with `symbol`, `amount`, and `amount_formatted`
  - `all_tokens`: Array of all tokens sorted by amount (descending)
- **Filters invalid tokens** (empty symbols, zero address contracts)

```python
for user_addr in related_users:
    stats = user_stats.get(user_addr, {})
    top_token = stats.get('top_token')
    all_tokens = stats.get('all_tokens', [])
    
    user_data = {
        'address': user_addr,
        'transaction_count': stats.get('count', 0),
        'total_eth': float(stats.get('total_eth', 0.0)),
        'total_eth_formatted': f"{stats.get('total_eth', 0.0):.4f}",
        'token_count': stats.get('token_count', 0)
    }
    
    # Add top token (for backward compatibility and quick display)
    if top_token:
        user_data['top_token'] = {
            'symbol': top_token.get('symbol', 'UNKNOWN'),
            'amount': float(top_token.get('amount', 0.0)),
            'amount_formatted': f"{top_token.get('amount', 0.0):.4f}"
        }
    
    # Add all tokens (sorted by amount descending)
    # Filter out invalid tokens (empty symbol, zero address contract)
    if all_tokens:
        user_data['all_tokens'] = [
            {
                'symbol': token.get('symbol', 'UNKNOWN'),
                'amount': float(token.get('amount', 0.0)),
                'amount_formatted': f"{token.get('amount', 0.0):.4f}",
                'contract': token.get('contract', '')
            }
            for token in all_tokens
            if token.get('symbol') and token.get('symbol', '').strip() != ''
            and token.get('contract') and token.get('contract') != '0x0000000000000000000000000000000000000000'
        ]
```

### Step 2: Return JSON Response (Line 123)

```python
return jsonify(result)
```

---

## Phase 8: Frontend Display

**File:** `frontend/src/components/Hero.tsx`

### Step 1: Receive Results (Line 86)

- Gets JSON response from backend

### Step 2: Navigate to Visualizer (Lines 91-96)

```typescript
navigate('/visualizer', { 
  state: { 
    analysisData: result,
    address: address
  } 
});
```

### Step 3: Display Results

**File:** `frontend/src/components/visualizer/EOAClusteringView.tsx`

- Shows clusters in bubble visualization
- Displays related users, exchange names, transaction counts
- **Bubble Colors:**
  - 🟡 **Gold/Orange**: Analyzed address (center)
  - 🟣 **Purple**: Deposit addresses
  - 🔵 **Cyan**: Exchange addresses
  - 🩷 **Pink**: Related users

**Token Information Display:**

When a user selects a bubble, the UI shows:
- **Left Sidebar:**
  - Total ETH (if any)
  - **Top Token** (amount + symbol, e.g., "100.0000 USDT")
  - **All Tokens** (if multiple tokens were sent, sorted by amount)
  - Transactions (with token count in parentheses if applicable)
- **Right Sidebar:**
  - Total ETH
  - **Top Token** (if available)
  - **All Tokens** (complete list with contract addresses)
  - **Token Transactions** count (if > 0)

**Example Display:**
```
Selected Node:
- Type: User
- Address: 0xeb0ebe7a0a0e7010aa28a6348a1f22b06815c548
- Total ETH: 0.0000 ETH
- Top Token: 100.0000 USDT
- All Tokens:
  * 100.0000 USDT (0xdac17f958d2ee523a2206206994597c13d831ec7)
  * 50.0000 USDC (0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48)
- Transactions: 2 (2 token)
- Token Transactions: 2
```

---

## Summary Flow Diagram

```
User Input (Frontend)
    ↓
Address Validation
    ↓
POST /api/analyze
    ↓
Backend: Detect Address Type
    ↓
Backend: analyze_eoa()
    ↓
cluster_addresses()
    ├─ Fetch user's transactions
    ├─ Extract deposit addresses
    └─ For each deposit:
        └─ analyze_deposit()
            ├─ Filter system/contracts
            ├─ Fetch deposit transactions (ETH + tokens)
            ├─ Count potential senders
            ├─ Validate senders (parallel)
            ├─ Collect stats (ETH + tokens)
            ├─ Merge ETH and token stats
            ├─ Sort and filter all tokens per user
            ├─ Identify top token per user
            ├─ Check exchange forwarding
            └─ Return cluster if valid
    ↓
Transform for Frontend
    ↓
Return JSON Response
    ↓
Frontend: Display Results
```

---

## Key Functions

### 1. `cluster_addresses()`
- **Location:** `backend/etherscan_deposit_clustering.py` (Line 674)
- **Purpose:** Main orchestrator - coordinates the entire clustering process
- **Input:** User address, exchange addresses list
- **Output:** List of clusters (sorted by size)

### 2. `analyze_deposit()`
- **Location:** `backend/etherscan_deposit_clustering.py` (Line 421)
- **Purpose:** Analyzes one deposit address for clustering potential
- **Input:** Deposit address, exchange set, sender threshold
- **Output:** Cluster data structure or None

### 3. `is_contract()`
- **Location:** `backend/etherscan_deposit_clustering.py` (Line 177)
- **Purpose:** Checks if an address is a smart contract
- **Method:** Uses `eth_getCode` API to check for bytecode
- **Caching:** LRU cache (2048 entries)

### 4. `is_high_activity_address()`
- **Location:** `backend/etherscan_deposit_clustering.py` (Line 240)
- **Purpose:** Detects high-activity addresses (likely services/exchanges)
- **Method:** Smart heuristic using transaction rate analysis
- **Threshold:** 50,000 transactions

### 5. `get_all_transactions()`
- **Location:** `backend/etherscan_deposit_clustering.py` (Line 127)
- **Purpose:** Fetches all transactions from Etherscan API
- **Features:** Pagination support, handles 10,000 result limit
- **Types:** Normal transactions (`txlist`) or internal transactions (`txlistinternal`)

### 6. `get_all_token_transfers()`
- **Location:** `backend/etherscan_deposit_clustering.py` (Line 354)
- **Purpose:** Fetches all ERC-20 token transfers
- **Features:** Pagination support, optional contract filter
- **Returns:** List of token transfer events with symbol, amount, decimals

### 7. `transform_clusters_for_frontend()`
- **Location:** `backend/api/app.py` (Line 166)
- **Purpose:** Transforms backend cluster data to frontend-friendly format
- **Features:** 
  - Adds exchange labels
  - Formats numbers (ETH and token amounts)
  - Includes complete token information (count, top token, all tokens)
  - Filters invalid tokens (empty symbols, zero addresses)
  - Handles token-only senders (0 ETH but has tokens)

### 8. `transformForwardClusters()`
- **Location:** `frontend/src/utils/dataTransform.ts` (Line 26)
- **Purpose:** Transforms cluster data into bubble visualization format
- **Features:**
  - Creates bubble positions and connections
  - Includes token metadata in bubble data
  - Handles analyzed address filtering

---

## Performance Notes

### Rate Limiting
- **Limit:** 4 calls/second (safe for free API)
- **Implementation:** `RateLimiter` class with thread-safe locking
- **Location:** `backend/etherscan_deposit_clustering.py` (Lines 29-46)

### Parallel Processing
- **Contract Checking:** 2 workers (`CONTRACT_CHECK_WORKERS = 2`)
- **Deposit Analysis:** 1 worker (`MAX_WORKERS = 1`) - sequential for API safety
- **Method:** `ThreadPoolExecutor` for parallel validation

### Early Exits
- **Sender Threshold:** Skip addresses with >400 unique senders
- **High-Activity Filter:** Skip addresses with >10,000 events
- **Purpose:** Prevents wasting time on service addresses

### Caching
- **Contract Checks:** LRU cache (2048 entries)
- **Purpose:** Avoid re-checking same addresses
- **Location:** `@lru_cache(maxsize=2048)` decorator

### API Call Optimization
- **Batch Checking:** Check unique senders once, not per transaction
- **Pagination:** Respects Etherscan's 10,000 result window
- **Retry Logic:** Exponential backoff for rate limit errors (HTTP 429)

---

## Data Flow Summary

| Phase | Component | Input | Output | API Calls |
|-------|-----------|-------|--------|-----------|
| 1-2 | Frontend | User address | HTTP POST | 0 |
| 3 | Backend API | HTTP POST | Address type | 1-2 |
| 4-5 | Clustering Engine | User address | Deposit addresses | ~2-20 |
| 6 | Deposit Analysis | Deposit address | Cluster data | ~5-50 per deposit |
| 7 | Transform | Cluster data | JSON | 0 |
| 8 | Frontend Display | JSON | Visualization | 0 |

**Total API Calls:** ~50-500 per analysis (depending on number of deposits)

---

**For detailed information about the improvements and optimizations made to the clustering engine, see [MAIN_SCRIPT_UPDATES.md](./MAIN_SCRIPT_UPDATES.md)**

---
