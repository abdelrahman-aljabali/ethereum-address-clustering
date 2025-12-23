"""
Address Type Detection Service
Determines if an address is an EOA, Token Contract, or other type
"""
import requests
from typing import Literal, Dict, Any
from functools import lru_cache

AddressType = Literal['eoa', 'token_contract', 'other_contract', 'invalid']

class AddressDetector:
    def __init__(self, etherscan_api_key: str, chain_id: str = '1'):
        self.api_key = etherscan_api_key
        self.chain_id = chain_id
        self.api_url = 'https://api.etherscan.io/v2/api'
    
    def validate_address(self, address: str) -> bool:
        """Validate Ethereum address format"""
        if not address:
            return False
        address = address.strip()
        if not address.startswith('0x'):
            return False
        if len(address) != 42:
            return False
        try:
            int(address, 16)
            return True
        except ValueError:
            return False
    
    @lru_cache(maxsize=1000)
    def detect_address_type(self, address: str) -> Dict[str, Any]:
        """
        Detect the type of Ethereum address
        Returns:
            {
                'type': 'eoa' | 'token_contract' | 'other_contract' | 'invalid',
                'is_contract': bool,
                'token_info': {...} if token,
                'contract_name': str if contract
            }
        """
        address = address.lower().strip()
        
        if not self.validate_address(address):
            return {
                'type': 'invalid',
                'is_contract': False,
                'error': 'Invalid address format'
            }
        
        try:
            # Check if it's a contract using Etherscan API
            params = {
                'module': 'contract',
                'action': 'getsourcecode',
                'address': address,
                'apikey': self.api_key,
                'chainid': self.chain_id
            }
            
            response = requests.get(self.api_url, params=params, timeout=10)
            response.raise_for_status()
            data = response.json()
            
            if data.get('status') != '1' or not data.get('result'):
                # No contract code = EOA (Externally Owned Account)
                return {
                    'type': 'eoa',
                    'is_contract': False,
                    'description': 'Externally Owned Account (User Wallet)'
                }
            
            contract_info = data['result'][0]
            contract_name = contract_info.get('ContractName', '')
            
            if not contract_name:
                # No contract name = EOA
                return {
                    'type': 'eoa',
                    'is_contract': False,
                    'description': 'Externally Owned Account (User Wallet)'
                }
            
            # It's a contract - now determine if it's a token
            abi = contract_info.get('ABI', '')
            
            # Check if it implements ERC-20 interface
            is_token = self._is_erc20_token(abi, address)
            
            if is_token:
                token_info = self._get_token_info(address)
                return {
                    'type': 'token_contract',
                    'is_contract': True,
                    'contract_name': contract_name,
                    'token_info': token_info,
                    'description': f'ERC-20 Token Contract: {token_info.get("name", contract_name)}'
                }
            else:
                return {
                    'type': 'other_contract',
                    'is_contract': True,
                    'contract_name': contract_name,
                    'description': f'Smart Contract: {contract_name}'
                }
                
        except Exception as e:
            print(f"Error detecting address type: {str(e)}")
            return {
                'type': 'invalid',
                'is_contract': False,
                'error': str(e)
            }
    
    def _is_erc20_token(self, abi: str, address: str) -> bool:
        """Check if contract implements ERC-20 standard"""
        if not abi or abi == 'Contract source code not verified':
            # Try alternate method - check for token transfer events
            return self._has_token_transfers(address)
        
        # Check for standard ERC-20 functions in ABI
        erc20_functions = ['totalSupply', 'balanceOf', 'transfer', 'allowance', 'approve', 'transferFrom']
        
        try:
            abi_lower = abi.lower()
            matches = sum(1 for func in erc20_functions if func.lower() in abi_lower)
            return matches >= 4  # At least 4 of 6 standard functions
        except:
            return False
    
    def _has_token_transfers(self, address: str) -> bool:
        """Check if address has token transfer events (alternative token detection)"""
        try:
            params = {
                'module': 'account',
                'action': 'tokentx',
                'contractaddress': address,
                'page': 1,
                'offset': 1,
                'sort': 'desc',
                'apikey': self.api_key,
                'chainid': self.chain_id
            }
            
            response = requests.get(self.api_url, params=params, timeout=10)
            data = response.json()
            
            return data.get('status') == '1' and len(data.get('result', [])) > 0
        except:
            return False
    
    def _get_token_info(self, address: str) -> Dict[str, Any]:
        """Get token information (name, symbol, decimals, total supply)"""
        try:
            # Get token info from a recent transaction
            params = {
                'module': 'account',
                'action': 'tokentx',
                'contractaddress': address,
                'page': 1,
                'offset': 1,
                'sort': 'desc',
                'apikey': self.api_key,
                'chainid': self.chain_id
            }
            
            response = requests.get(self.api_url, params=params, timeout=10)
            data = response.json()
            
            if data.get('status') == '1' and data.get('result'):
                tx = data['result'][0]
                return {
                    'name': tx.get('tokenName', 'Unknown'),
                    'symbol': tx.get('tokenSymbol', '?'),
                    'decimals': tx.get('tokenDecimal', '18')
                }
            
            return {
                'name': 'Unknown Token',
                'symbol': '?',
                'decimals': '18'
            }
        except:
            return {
                'name': 'Unknown Token',
                'symbol': '?',
                'decimals': '18'
            }

