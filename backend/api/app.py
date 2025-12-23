"""
Main Flask API Application
Production-ready REST API for Ethereum address analysis
"""
from flask import Flask, request, jsonify
from flask_cors import CORS
import os
import sys
from pathlib import Path

# Add parent directory to path to import existing scripts
sys.path.insert(0, str(Path(__file__).parent.parent))

from api.services.address_detector import AddressDetector
import etherscan_deposit_clustering as clustering

app = Flask(__name__)
CORS(app)  # Enable CORS for frontend

# Configuration
ETHERSCAN_API_KEY = os.getenv('ETHERSCAN_API_KEY')
if not ETHERSCAN_API_KEY:
    raise ValueError("ETHERSCAN_API_KEY environment variable not set. Please set it in your .env file.")

CHAIN_ID = os.getenv('CHAIN_ID', '1')
# CSV file is in parent directory (backend/)
CSV_FILE = os.getenv('CSV_FILE', str(Path(__file__).parent.parent / 'collected_addresses.csv'))

# Initialize services
detector = AddressDetector(ETHERSCAN_API_KEY, CHAIN_ID)

# Load exchange addresses once at startup
print("Loading exchange addresses...")
exchange_addresses, exchange_labels = clustering.load_exchange_addresses(CSV_FILE)
print(f"Loaded {len(exchange_addresses)} exchange addresses")


@app.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint for cloud deployment"""
    return jsonify({
        'status': 'healthy',
        'service': 'flowsphere-api',
        'exchanges_loaded': len(exchange_addresses)
    })


@app.route('/api/detect', methods=['POST'])
def detect_address():
    """
    Detect address type
    POST /api/detect
    Body: { "address": "0x..." }
    """
    try:
        data = request.json
        address = data.get('address', '').strip().lower()
        
        if not address:
            return jsonify({'error': 'Address is required'}), 400
        
        detection_result = detector.detect_address_type(address)
        return jsonify(detection_result)
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/analyze', methods=['POST'])
def analyze_address():
    """
    Main analysis endpoint - routes to appropriate analyzer based on address type
    POST /api/analyze
    Body: { 
        "address": "0x...",
        "analysis_type": "auto" | "forward" | "backward" | "both"  (optional, default: "both")
    }
    """
    try:
        data = request.json
        address = data.get('address', '').strip().lower()
        analysis_type = data.get('analysis_type', 'both')
        
        if not address:
            return jsonify({'error': 'Address is required'}), 400
        
        # Step 1: Detect address type
        print(f"Analyzing address: {address}")
        detection = detector.detect_address_type(address)
        
        if detection['type'] == 'invalid':
            return jsonify({
                'error': 'Invalid address',
                'details': detection.get('error', 'Invalid Ethereum address format')
            }), 400
        
        # Step 2: Route to appropriate analyzer
        result = {
            'address': address,
            'address_type': detection['type'],
            'address_info': detection,
            'analysis_type': analysis_type
        }
        
        if detection['type'] == 'eoa':
            # EOA Analysis (your current clustering script)
            print(f"Running EOA analysis for {address}")
            eoa_result = analyze_eoa(address, analysis_type)
            result.update(eoa_result)
            
        elif detection['type'] == 'token_contract':
            # Token Analysis (to be implemented)
            print(f"Token contract detected: {detection.get('contract_name')}")
            result['message'] = 'Token analysis coming soon'
            result['token_info'] = detection.get('token_info')
            # TODO: Implement token holder analysis
            
        elif detection['type'] == 'other_contract':
            # Other contract types
            result['message'] = 'Contract analysis not yet implemented'
            result['contract_name'] = detection.get('contract_name')
        
        return jsonify(result)
        
    except Exception as e:
        print(f"Analysis error: {str(e)}")
        return jsonify({'error': str(e)}), 500


def analyze_eoa(address: str, analysis_type: str = 'both'):
    """
    Analyze EOA (Externally Owned Account) using clustering algorithms
    """
    result = {}
    
    try:
        if analysis_type in ('forward', 'both'):
            # Forward clustering: Find deposits and exchanges
            print("Running forward clustering...")
            forward_clusters = clustering.cluster_addresses(address, exchange_addresses)
            
            result['forward_clustering'] = {
                'clusters': transform_clusters_for_frontend(forward_clusters, exchange_labels),
                'cluster_count': len(forward_clusters),
                'description': 'Deposits to exchanges made by this address'
            }
        
        if analysis_type in ('backward', 'both'):
            # Backward clustering: Find funding sources
            print("Running backward clustering...")
            funding_sources = clustering.find_funding_sources(address, exchange_addresses, exchange_labels)
            
            result['backward_clustering'] = {
                'sources': transform_funding_sources_for_frontend(funding_sources),
                'source_count': len(funding_sources),
                'description': 'Exchange addresses that funded this address'
            }
        
        return result
        
    except Exception as e:
        print(f"EOA analysis error: {str(e)}")
        return {'error': f'Analysis failed: {str(e)}'}


def transform_clusters_for_frontend(clusters, exchange_labels):
    """
    Transform cluster data to frontend-friendly format
    """
    if not clusters:
        return []
    
    transformed = []
    for cluster in clusters:
        deposit = cluster.get('deposit')
        exchange = cluster.get('exchange')
        related_users = cluster.get('related_users', [])
        user_stats = cluster.get('user_stats', {})
        
        # Get exchange label
        exchange_label = exchange_labels.get(exchange, exchange) if exchange else 'Unknown'
        
        # Transform related users with their stats
        users = []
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
            
            users.append(user_data)
        
        transformed.append({
            'deposit_address': deposit,
            'exchange_address': exchange,
            'exchange_name': exchange_label,
            'cluster_size': cluster.get('cluster_size', 0),
            'related_users': users,
            'forwarded_via': cluster.get('forwarded_via', 'unknown')
        })
    
    return transformed


def transform_funding_sources_for_frontend(funding_sources):
    """
    Transform funding sources to frontend-friendly format
    """
    if not funding_sources:
        return []
    
    import datetime
    transformed = []
    
    for address, data in funding_sources.items():
        source = {
            'address': address,
            'label': data.get('label', address),
            'transaction_count': data.get('count', 0),
            'total_amount': sum(data.get('values', [])),
            'average_amount': sum(data.get('values', [])) / len(data.get('values', [])) if data.get('values') else 0,
            'first_seen': datetime.datetime.fromtimestamp(data.get('first_seen', 0)).isoformat() if data.get('first_seen') else None,
            'last_seen': datetime.datetime.fromtimestamp(data.get('last_seen', 0)).isoformat() if data.get('last_seen') else None,
        }
        
        # Calculate time spread
        if len(data.get('timestamps', [])) > 1:
            time_spread = (max(data['timestamps']) - min(data['timestamps'])).days
        else:
            time_spread = 0
        source['time_spread_days'] = time_spread
        
        transformed.append(source)
    
    return transformed


if __name__ == '__main__':
    # Use port 5001 by default to avoid conflict with macOS AirPlay Receiver (port 5000)
    port = int(os.getenv('PORT', 5001))
    debug = os.getenv('DEBUG', 'False').lower() == 'true'
    app.run(host='0.0.0.0', port=port, debug=debug)

