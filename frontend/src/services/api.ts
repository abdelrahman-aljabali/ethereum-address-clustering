/**
 * FlowSphere API Client
 * TypeScript client for interacting with the backend API
 */

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';

export interface AddressDetection {
  type: 'eoa' | 'token_contract' | 'other_contract' | 'invalid';
  is_contract: boolean;
  description?: string;
  contract_name?: string;
  token_info?: {
    name: string;
    symbol: string;
    decimals: string;
  };
  error?: string;
}

export interface RelatedUser {
  address: string;
  transaction_count: number;
  total_eth: number;
  total_eth_formatted: string;
  token_count?: number;
  top_token?: {
    symbol: string;
    amount: number;
    amount_formatted: string;
  };
  all_tokens?: Array<{
    symbol: string;
    amount: number;
    amount_formatted: string;
    contract: string;
  }>;
}

export interface ForwardCluster {
  deposit_address: string;
  exchange_address: string;
  exchange_name: string;
  cluster_size: number;
  related_users: RelatedUser[];
  forwarded_via: string;
}

export interface FundingSource {
  address: string;
  label: string;
  transaction_count: number;
  total_amount: number;
  average_amount: number;
  first_seen: string | null;
  last_seen: string | null;
  time_spread_days: number;
}

export interface AnalysisResult {
  address: string;
  address_type: string;
  address_info: AddressDetection;
  analysis_type: string;
  forward_clustering?: {
    clusters: ForwardCluster[];
    cluster_count: number;
    description: string;
  };
  backward_clustering?: {
    sources: FundingSource[];
    source_count: number;
    description: string;
  };
  message?: string;
  token_info?: any;
  error?: string;
}

/**
 * Check if the API is healthy
 */
export async function checkHealth(): Promise<{ status: string; service: string; exchanges_loaded: number }> {
  const response = await fetch(`${API_BASE_URL}/health`);
  if (!response.ok) {
    throw new Error('API health check failed');
  }
  return response.json();
}

/**
 * Detect the type of an Ethereum address
 */
export async function detectAddress(address: string): Promise<AddressDetection> {
  const response = await fetch(`${API_BASE_URL}/api/detect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ address }),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to detect address type');
  }

  return response.json();
}

/**
 * Analyze an Ethereum address
 * @param address - The Ethereum address to analyze
 * @param analysisType - Type of analysis: 'forward', 'backward', or 'both'
 */
export async function analyzeAddress(
  address: string,
  analysisType: 'forward' | 'backward' | 'both' = 'both'
): Promise<AnalysisResult> {
  // Create abort controller with 30 minute timeout for long analyses
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30 * 60 * 1000); // 30 minutes

  try {
    const response = await fetch(`${API_BASE_URL}/api/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        address,
        analysis_type: analysisType,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Analysis failed');
    }

    return response.json();
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Analysis timed out after 30 minutes. Try analyzing an address with fewer transactions.');
    }
    throw error;
  }
}

/**
 * Validate Ethereum address format
 */
export function isValidAddress(address: string): boolean {
  if (!address) return false;
  const trimmed = address.trim();
  if (!trimmed.startsWith('0x')) return false;
  if (trimmed.length !== 42) return false;
  try {
    parseInt(trimmed, 16);
    return true;
  } catch {
    return false;
  }
}

export default {
  checkHealth,
  detectAddress,
  analyzeAddress,
  isValidAddress,
};

