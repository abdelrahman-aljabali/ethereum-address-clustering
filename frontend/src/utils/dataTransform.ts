/**
 * Data Transformation Utilities
 * Transforms API responses into bubble visualization data
 */

import { ForwardCluster, FundingSource } from "@/services/api";

export interface BubbleData {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  label: string;
  value: number;
  type: 'user' | 'deposit' | 'exchange' | 'target';
  connections: string[];
  metadata: Record<string, any>;
}

/**
 * Transform forward clustering data to bubble visualization
 * Shows: Analyzed Address (center) → Deposit addresses → Exchange wallets
 * Improved layout with better spacing and collision avoidance
 */
export function transformForwardClusters(
  clusters: ForwardCluster[],
  analyzedAddress?: string
): BubbleData[] {
  const bubbles: BubbleData[] = [];
  const canvas = { width: 2400, height: 1600, centerX: 1200, centerY: 800 }; // Larger canvas

  // If no clusters, return empty
  if (!clusters || clusters.length === 0) return bubbles;

  // Add central analyzed address bubble if provided
  if (analyzedAddress) {
    // Calculate total transaction volume across all clusters
    const totalVolume = clusters.reduce((sum, cluster) => {
      return sum + cluster.related_users.reduce((userSum, user) => userSum + user.total_eth, 0);
    }, 0);
    
    // Find max volume among all users for proportional sizing (same as user bubbles)
    const allUsers = clusters.flatMap(c => c.related_users);
    const maxEth = allUsers.length > 0 ? Math.max(...allUsers.map(u => u.total_eth)) : 1;
    
    // Size proportionally like other user bubbles
    const sizeRatio = maxEth > 0 ? Math.min(totalVolume / (clusters.length * maxEth), 1) : 0.5;
    const finalRadius = 20 + sizeRatio * 40; // Same sizing formula as user bubbles (20-60px range)
    
    bubbles.push({
      id: `analyzed-${analyzedAddress}`,
      x: canvas.centerX,
      y: canvas.centerY,
      radius: finalRadius,
      color: 'rgba(251, 191, 36, 0.8)', // GOLD/ORANGE - Main analyzed address
      label: analyzedAddress.substring(0, 6) + '...' + analyzedAddress.substring(38),
      value: totalVolume,
      type: 'user',
      connections: clusters.map((c, idx) => `deposit-${idx}-${c.deposit_address}`),
      metadata: {
        address: analyzedAddress,
        cluster_count: clusters.length,
        total_volume: totalVolume,
        is_analyzed: true
      }
    });
  }

  // Calculate adaptive distances based on number of clusters
  const clusterCount = clusters.length;
  // If we have a central analyzed address, push everything further out
  const hasCenter = !!analyzedAddress;
  const baseDistance = hasCenter 
    ? Math.max(450, 350 + clusterCount * 25)  // Further out with center
    : Math.min(400, 200 + clusterCount * 30);  // Original distance without center
  const exchangeDistance = baseDistance + 280; // More space between deposit and exchange

  clusters.forEach((cluster, clusterIndex) => {
    // Better angular distribution
    const angle = (clusterIndex / clusters.length) * Math.PI * 2;
    
    // Deposit address (center of cluster)
    const depositX = canvas.centerX + Math.cos(angle) * baseDistance;
    const depositY = canvas.centerY + Math.sin(angle) * baseDistance;

    const depositRadius = Math.min(60, 35 + Math.sqrt(cluster.cluster_size) * 3); // Scale with cluster size

    const depositId = `deposit-${clusterIndex}-${cluster.deposit_address}`;
    const exchangeId = `exchange-${clusterIndex}-${cluster.exchange_address}`;

    bubbles.push({
      id: depositId,
      x: depositX,
      y: depositY,
      radius: depositRadius,
      color: 'rgba(168, 85, 247, 0.6)', // Purple for deposits
      label: cluster.deposit_address.substring(0, 6) + '...' + cluster.deposit_address.substring(38),
      value: cluster.cluster_size,
      type: 'deposit',
      connections: cluster.related_users.slice(0, 10).map((u, idx) => `user-${clusterIndex}-${idx}-${u.address}`).concat([exchangeId]),
      metadata: {
        address: cluster.deposit_address,
        cluster_size: cluster.cluster_size,
        exchange: cluster.exchange_name,
        forwarded_via: cluster.forwarded_via
      }
    });

    // Exchange address (further away)
    const exchangeX = canvas.centerX + Math.cos(angle) * exchangeDistance;
    const exchangeY = canvas.centerY + Math.sin(angle) * exchangeDistance;

    bubbles.push({
      id: exchangeId,
      x: exchangeX,
      y: exchangeY,
      radius: 60,
      color: 'rgba(34, 211, 238, 0.6)', // Cyan for exchanges
      label: cluster.exchange_name || 'Exchange',
      value: cluster.cluster_size,
      type: 'exchange',
      connections: [depositId],
      metadata: {
        address: cluster.exchange_address,
        name: cluster.exchange_name
      }
    });

    // User addresses (satellites around deposit) - better spacing
    const userCount = Math.min(cluster.related_users.length, 10);
    const userDistance = hasCenter 
      ? baseDistance - 150  // Closer spacing to deposit when center exists
      : baseDistance - 180;  // Original spacing
    const arcSpan = Math.PI * 0.8; // Wider arc for users
    
    cluster.related_users.slice(0, 10).forEach((user, userIndex) => {
      // Distribute users in an arc around the deposit
      const userAngle = angle + (userIndex / Math.max(userCount - 1, 1)) * arcSpan - arcSpan / 2;
      const userX = canvas.centerX + Math.cos(userAngle) * userDistance;
      const userY = canvas.centerY + Math.sin(userAngle) * userDistance;

      // Size based on ETH amount (relative to max in cluster)
      const maxEth = Math.max(...cluster.related_users.map(u => u.total_eth));
      const sizeRatio = maxEth > 0 ? user.total_eth / maxEth : 0.5;
      const radius = 20 + sizeRatio * 30; // Larger bubbles

      bubbles.push({
        id: `user-${clusterIndex}-${userIndex}-${user.address}`,
        x: userX,
        y: userY,
        radius,
        color: 'rgba(236, 72, 153, 0.6)', // Pink for users
        label: user.address.substring(0, 6) + '...',
        value: user.total_eth,
        type: 'user',
        connections: [depositId],
        metadata: {
          address: user.address,
          transaction_count: user.transaction_count,
          total_eth: user.total_eth,
          token_count: user.token_count,
          top_token: user.top_token,
          all_tokens: user.all_tokens
        }
      });
    });
  });

  return bubbles;
}

/**
 * Transform backward clustering data to bubble visualization
 * Shows: Exchange addresses → Target address
 * Improved layout with better spacing
 */
export function transformBackwardSources(
  sources: FundingSource[],
  targetAddress: string
): BubbleData[] {
  const bubbles: BubbleData[] = [];
  const canvas = { width: 2400, height: 1600, centerX: 1200, centerY: 800 }; // Larger canvas

  // If no sources, return empty
  if (!sources || sources.length === 0) return bubbles;

  // Target address in center - THE MAIN ADDRESS BEING ANALYZED
  const targetId = `target-${targetAddress}`;
  
  // Calculate total received amount
  const totalReceived = sources.reduce((sum, s) => sum + s.total_amount, 0);
  
  // Size based on total received (same logic as source bubbles for consistency)
  const maxAmount = Math.max(...sources.map(s => s.total_amount), totalReceived);
  const sizeRatio = maxAmount > 0 ? totalReceived / maxAmount : 0.5;
  const targetRadius = Math.min(Math.max(40 + sizeRatio * 50, 35), 90); // Between 35 and 90px
  
  bubbles.push({
    id: targetId,
    x: canvas.centerX,
    y: canvas.centerY,
    radius: targetRadius,
    color: 'rgba(251, 191, 36, 0.8)', // GOLD/ORANGE - Main analyzed address
    label: targetAddress.substring(0, 6) + '...' + targetAddress.substring(38),
    value: totalReceived,
    type: 'target',
    connections: sources.map((s, idx) => `source-${idx}-${s.address}`),
    metadata: {
      address: targetAddress,
      source_count: sources.length,
      total_received: totalReceived,
      is_analyzed: true  // Mark as the main analyzed address
    }
  });

  // Calculate adaptive distance based on number of sources
  const sourceCount = sources.length;
  const baseDistance = Math.max(450, 350 + sourceCount * 25); // More spacing with more sources

  // Source exchanges around target
  sources.forEach((source, index) => {
    const angle = (index / sources.length) * Math.PI * 2;
    const x = canvas.centerX + Math.cos(angle) * baseDistance;
    const y = canvas.centerY + Math.sin(angle) * baseDistance;

    // Size based on total amount (relative to max)
    const maxAmount = Math.max(...sources.map(s => s.total_amount));
    const sizeRatio = maxAmount > 0 ? source.total_amount / maxAmount : 0.5;
    const radius = 40 + sizeRatio * 50; // Larger bubbles

    bubbles.push({
      id: `source-${index}-${source.address}`,
      x,
      y,
      radius,
      color: 'rgba(34, 211, 238, 0.6)', // Cyan for exchanges
      label: source.label || 'Exchange',
      value: source.total_amount,
      type: 'exchange',
      connections: [targetId],
      metadata: {
        address: source.address,
        label: source.label,
        transaction_count: source.transaction_count,
        total_amount: source.total_amount,
        average_amount: source.average_amount,
        first_seen: source.first_seen,
        last_seen: source.last_seen,
        time_spread_days: source.time_spread_days
      }
    });
  });

  return bubbles;
}

/**
 * Find a bubble by click coordinates
 */
export function findBubbleAtPosition(
  bubbles: BubbleData[],
  x: number,
  y: number
): BubbleData | null {
  return bubbles.find(bubble => {
    const distance = Math.sqrt((x - bubble.x) ** 2 + (y - bubble.y) ** 2);
    return distance <= bubble.radius;
  }) || null;
}

