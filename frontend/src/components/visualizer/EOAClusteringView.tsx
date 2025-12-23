/**
 * EOA Clustering Visualization View
 * Displays forward and backward clustering analysis for EOA addresses
 */

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Eye, Copy, ExternalLink, ArrowRight, ArrowLeft, ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import { AnalysisResult } from "@/services/api";
import { BubbleData, transformForwardClusters, transformBackwardSources, findBubbleAtPosition } from "@/utils/dataTransform";

interface EOAClusteringViewProps {
  data: AnalysisResult;
  address: string;
}

const EOAClusteringView = ({ data, address }: EOAClusteringViewProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [viewMode, setViewMode] = useState<'forward' | 'backward'>('forward');
  const [bubbles, setBubbles] = useState<BubbleData[]>([]);
  const [selectedBubble, setSelectedBubble] = useState<BubbleData | null>(null);
  
  // Zoom and Pan state - Start zoomed out to fit larger canvas
  const [zoom, setZoom] = useState(0.35); // Start at 35% to fit the larger spread (was 40%)
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [lastMousePos, setLastMousePos] = useState({ x: 0, y: 0 });
  
  // Bubble dragging state
  const [draggingBubble, setDraggingBubble] = useState<BubbleData | null>(null);
  const [dragStartPos, setDragStartPos] = useState({ x: 0, y: 0 });
  const [hoveringBubble, setHoveringBubble] = useState<BubbleData | null>(null);

  // Transform data when view mode changes
  useEffect(() => {
    if (viewMode === 'forward' && data.forward_clustering) {
      const forwardBubbles = transformForwardClusters(
        data.forward_clustering.clusters,
        address  // Pass the analyzed address
      );
      setBubbles(forwardBubbles);
      setSelectedBubble(null);
    } else if (viewMode === 'backward' && data.backward_clustering) {
      const backwardBubbles = transformBackwardSources(
        data.backward_clustering.sources,
        address
      );
      setBubbles(backwardBubbles);
      setSelectedBubble(null);
    }
    // Reset zoom and pan when switching views
    setZoom(0.35);
    setPanOffset({ x: 0, y: 0 });
  }, [data, viewMode, address]);

  // Transform screen coordinates to world coordinates (accounting for zoom/pan)
  const screenToWorld = (screenX: number, screenY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: screenX, y: screenY };
    
    const rect = canvas.getBoundingClientRect();
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    
    const worldX = (screenX - rect.left - centerX - panOffset.x) / zoom + centerX;
    const worldY = (screenY - rect.top - centerY - panOffset.y) / zoom + centerY;
    
    return { x: worldX, y: worldY };
  };

  // Reset view to default zoom and position
  const resetView = () => {
    setZoom(0.35); // Reset to initial zoom
    setPanOffset({ x: 0, y: 0 });
  };

  // Handle zoom in
  const handleZoomIn = () => {
    setZoom(prev => Math.min(prev * 1.2, 5)); // Max zoom 5x
  };

  // Handle zoom out
  const handleZoomOut = () => {
    setZoom(prev => Math.max(prev / 1.2, 0.2)); // Min zoom 0.2x
  };

  // Draw bubbles on canvas with zoom and pan
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Save context state
    ctx.save();

    // Apply transformations (zoom and pan)
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    
    ctx.translate(centerX + panOffset.x, centerY + panOffset.y);
    ctx.scale(zoom, zoom);
    ctx.translate(-centerX, -centerY);

    // Draw connections first (behind bubbles)
    bubbles.forEach((bubble) => {
      bubble.connections.forEach((connId) => {
        const connBubble = bubbles.find((b) => b.id === connId);
        if (connBubble) {
          ctx.beginPath();
          ctx.strokeStyle = selectedBubble?.id === bubble.id || selectedBubble?.id === connId
            ? "rgba(168, 85, 247, 0.5)"
            : "rgba(100, 116, 139, 0.2)";
          ctx.lineWidth = (selectedBubble?.id === bubble.id || selectedBubble?.id === connId ? 3 : 2) / zoom;
          ctx.moveTo(bubble.x, bubble.y);
          ctx.lineTo(connBubble.x, connBubble.y);
          ctx.stroke();
        }
      });
    });

    // Draw bubbles
    bubbles.forEach((bubble) => {
      ctx.beginPath();
      ctx.arc(bubble.x, bubble.y, bubble.radius, 0, Math.PI * 2);
      
      const isSelected = selectedBubble?.id === bubble.id;
      const isHovered = hoveringBubble?.id === bubble.id && !draggingBubble;
      
      // Highlight selected or hovered bubble
      if (isSelected) {
        ctx.fillStyle = bubble.color.replace("0.6", "0.8");
        ctx.strokeStyle = bubble.color.replace("0.6", "1");
        ctx.lineWidth = 3 / zoom;
      } else if (isHovered) {
        ctx.fillStyle = bubble.color.replace("0.6", "0.7");
        ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
        ctx.lineWidth = 2.5 / zoom;
      } else {
        ctx.fillStyle = bubble.color;
        ctx.strokeStyle = bubble.color.replace("0.6", "0.8");
        ctx.lineWidth = 2 / zoom;
      }
      
      ctx.fill();
      ctx.stroke();

      // Draw label (scale font size with zoom for readability)
      const fontSize = bubble.type === 'exchange' || bubble.type === 'deposit' ? 14 : 12;
      ctx.fillStyle = "white";
      ctx.font = `${fontSize / zoom}px Inter`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(bubble.label, bubble.x, bubble.y);
    });

    // Restore context state
    ctx.restore();
  }, [bubbles, selectedBubble, hoveringBubble, zoom, panOffset, draggingBubble]);

  // Handle canvas click (with zoom/pan transformation)
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPanning || draggingBubble) return; // Don't select if we were panning or dragging
    
    const worldPos = screenToWorld(e.clientX, e.clientY);
    const clicked = findBubbleAtPosition(bubbles, worldPos.x, worldPos.y);
    setSelectedBubble(clicked);
  };

  // Handle mouse wheel for zooming
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    
    const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom(prev => Math.min(Math.max(prev * zoomFactor, 0.2), 5));
  };

  // Handle mouse down for panning or bubble dragging
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 0) { // Left click
      const worldPos = screenToWorld(e.clientX, e.clientY);
      const clickedBubble = findBubbleAtPosition(bubbles, worldPos.x, worldPos.y);
      
      if (clickedBubble) {
        // Start dragging the bubble
        setDraggingBubble(clickedBubble);
        setDragStartPos({ x: worldPos.x, y: worldPos.y });
        setSelectedBubble(clickedBubble);
      } else {
        // Start panning the canvas
        setIsPanning(true);
        setLastMousePos({ x: e.clientX, y: e.clientY });
      }
    }
  };

  // Handle mouse move for panning or bubble dragging
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPanning) {
      // Pan the canvas
      const dx = e.clientX - lastMousePos.x;
      const dy = e.clientY - lastMousePos.y;
      
      setPanOffset(prev => ({
        x: prev.x + dx,
        y: prev.y + dy
      }));
      
      setLastMousePos({ x: e.clientX, y: e.clientY });
    } else if (draggingBubble) {
      // Drag the bubble
      const worldPos = screenToWorld(e.clientX, e.clientY);
      const dx = worldPos.x - dragStartPos.x;
      const dy = worldPos.y - dragStartPos.y;
      
      // Update bubble position
      setBubbles(prev => prev.map(bubble => 
        bubble.id === draggingBubble.id
          ? { ...bubble, x: bubble.x + dx, y: bubble.y + dy }
          : bubble
      ));
      
      // Update drag start position for next move
      setDragStartPos({ x: worldPos.x, y: worldPos.y });
      
      // Update dragging bubble reference with new position
      setDraggingBubble(prev => 
        prev ? { ...prev, x: prev.x + dx, y: prev.y + dy } : null
      );
    } else {
      // Check if hovering over a bubble (for cursor feedback)
      const worldPos = screenToWorld(e.clientX, e.clientY);
      const hoveredBubble = findBubbleAtPosition(bubbles, worldPos.x, worldPos.y);
      setHoveringBubble(hoveredBubble);
    }
  };

  // Handle mouse up to stop panning or dragging
  const handleMouseUp = () => {
    setIsPanning(false);
    setDraggingBubble(null);
  };

  // Copy address to clipboard
  const copyAddress = (addr: string) => {
    navigator.clipboard.writeText(addr);
  };

  const hasForward = data.forward_clustering && data.forward_clustering.cluster_count > 0;
  const hasBackward = data.backward_clustering && data.backward_clustering.source_count > 0;

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Left Sidebar - Cluster Details */}
      <div className="w-80 border-r border-border bg-card/30 p-4 overflow-y-auto">
        <div className="space-y-4">
          {/* View Mode Toggle */}
          <Card className="p-4 bg-card border-border">
            <h3 className="font-semibold mb-3">Analysis Mode</h3>
            <div className="flex flex-col gap-2">
              <Button
                variant={viewMode === 'forward' ? 'default' : 'outline'}
                onClick={() => setViewMode('forward')}
                disabled={!hasForward}
                className="w-full justify-start h-auto py-3 px-4"
              >
                <div className="flex items-center justify-between w-full">
                  <div className="flex items-center gap-3">
                    <ArrowRight className="w-5 h-5" />
                    <div className="text-left">
                      <div className="font-semibold">Outgoing Flow</div>
                      <div className="text-xs text-muted-foreground font-normal">
                        Deposits to exchanges
                      </div>
                    </div>
                  </div>
                  {hasForward && (
                    <Badge variant="secondary" className="ml-2">
                      {data.forward_clustering?.cluster_count}
                    </Badge>
                  )}
                </div>
              </Button>
              <Button
                variant={viewMode === 'backward' ? 'default' : 'outline'}
                onClick={() => setViewMode('backward')}
                disabled={!hasBackward}
                className="w-full justify-start h-auto py-3 px-4"
              >
                <div className="flex items-center justify-between w-full">
                  <div className="flex items-center gap-3">
                    <ArrowLeft className="w-5 h-5" />
                    <div className="text-left">
                      <div className="font-semibold">Funding Sources</div>
                      <div className="text-xs text-muted-foreground font-normal">
                        Where funds came from
                      </div>
                    </div>
                  </div>
                  {hasBackward && (
                    <Badge variant="secondary" className="ml-2">
                      {data.backward_clustering?.source_count}
                    </Badge>
                  )}
                </div>
              </Button>
            </div>
          </Card>

          {/* Selected Bubble Details */}
          {selectedBubble ? (
            <Card className="p-4 bg-card border-border animate-fade-in">
              <div className="flex items-center justify-between mb-3">
                <Badge variant="outline">
                  {selectedBubble.type === 'user' && '👤 User'}
                  {selectedBubble.type === 'deposit' && '📍 Deposit'}
                  {selectedBubble.type === 'exchange' && '🏦 Exchange'}
                  {selectedBubble.type === 'target' && '🎯 Target'}
                </Badge>
                <div className="flex gap-1">
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="h-7 w-7 p-0"
                    onClick={() => copyAddress(selectedBubble.metadata.address)}
                  >
                    <Copy className="w-3 h-3" />
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="h-7 w-7 p-0"
                    onClick={() => window.open(`https://etherscan.io/address/${selectedBubble.metadata.address}`, '_blank')}
                  >
                    <ExternalLink className="w-3 h-3" />
                  </Button>
                </div>
              </div>

              <div className="text-xs font-mono text-muted-foreground mb-3 break-all">
                {selectedBubble.metadata.address}
              </div>

              <div className="space-y-3">
                {selectedBubble.metadata.total_eth !== undefined && (
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">Total ETH</div>
                    <div className="text-lg font-bold">{selectedBubble.metadata.total_eth.toFixed(4)} ETH</div>
                  </div>
                )}
                
                {selectedBubble.metadata.top_token && (
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">Top Token</div>
                    <div className="text-lg font-bold">
                      {selectedBubble.metadata.top_token.amount_formatted} {selectedBubble.metadata.top_token.symbol}
                    </div>
                  </div>
                )}
                
                {selectedBubble.metadata.all_tokens && selectedBubble.metadata.all_tokens.length > 1 && (
                  <div>
                    <div className="text-xs text-muted-foreground mb-2">All Tokens ({selectedBubble.metadata.all_tokens.length})</div>
                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                      {selectedBubble.metadata.all_tokens.map((token, idx) => (
                        <div key={idx} className="flex items-center justify-between text-sm bg-muted/30 rounded px-2 py-1">
                          <span className="font-medium">{token.symbol}</span>
                          <span className="text-muted-foreground">{token.amount_formatted}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                
                {selectedBubble.metadata.transaction_count !== undefined && (
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">Transactions</div>
                    <div className="text-lg font-semibold">
                      {selectedBubble.metadata.transaction_count}
                      {selectedBubble.metadata.token_count !== undefined && selectedBubble.metadata.token_count > 0 && (
                        <span className="text-xs text-muted-foreground ml-1">
                          ({selectedBubble.metadata.token_count} token{selectedBubble.metadata.token_count !== 1 ? 's' : ''})
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {selectedBubble.metadata.cluster_size !== undefined && (
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">Cluster Size</div>
                    <div className="text-lg font-semibold">{selectedBubble.metadata.cluster_size} addresses</div>
                  </div>
                )}

                {selectedBubble.metadata.total_amount !== undefined && (
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">Total Funded</div>
                    <div className="text-lg font-bold">{selectedBubble.metadata.total_amount.toFixed(4)} ETH</div>
                  </div>
                )}

                {selectedBubble.metadata.average_amount !== undefined && (
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">Average Amount</div>
                    <div className="text-sm font-semibold">{selectedBubble.metadata.average_amount.toFixed(4)} ETH</div>
                  </div>
                )}

                {selectedBubble.metadata.time_spread_days !== undefined && (
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">Time Span</div>
                    <div className="text-sm font-semibold">{selectedBubble.metadata.time_spread_days} days</div>
                  </div>
                )}
              </div>
            </Card>
          ) : (
            <Card className="p-4 bg-card/50 border-border">
              <div className="text-center py-8">
                <div className="w-12 h-12 bg-muted rounded-full flex items-center justify-center mx-auto mb-3">
                  <Eye className="w-6 h-6 text-muted-foreground" />
                </div>
                <h3 className="font-semibold mb-1">Select a Bubble</h3>
                <p className="text-xs text-muted-foreground">
                  Click any bubble to view details
                </p>
              </div>
            </Card>
          )}

          {/* Legend */}
          <Card className="p-4 bg-card/50 border-border">
            <h3 className="font-semibold mb-3 text-sm">Color Legend</h3>
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-[rgba(251,191,36,0.8)] ring-2 ring-amber-500/20"></div>
                <span className="text-xs font-medium">Analyzed Address</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-[rgba(168,85,247,0.6)]"></div>
                <span className="text-xs text-muted-foreground">Deposit Addresses</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-[rgba(34,211,238,0.6)]"></div>
                <span className="text-xs text-muted-foreground">Exchange Wallets</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-[rgba(236,72,153,0.6)]"></div>
                <span className="text-xs text-muted-foreground">Related Users</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-0.5 bg-[rgba(100,116,139,0.3)]"></div>
                <span className="text-xs text-muted-foreground">Connection</span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Center - Canvas */}
      <div className="flex-1 relative bg-background">
        {bubbles.length > 0 ? (
          <>
                    <canvas
                      ref={canvasRef}
                      onClick={handleCanvasClick}
                      onWheel={handleWheel}
                      onMouseDown={handleMouseDown}
                      onMouseMove={handleMouseMove}
                      onMouseUp={handleMouseUp}
                      onMouseLeave={handleMouseUp}
                      className={`w-full h-full ${
                        draggingBubble 
                          ? 'cursor-grabbing' 
                          : isPanning 
                            ? 'cursor-grabbing'
                            : hoveringBubble
                              ? 'cursor-move'
                              : 'cursor-grab'
                      }`}
                    />
            
            {/* Zoom Controls */}
            <div className="absolute bottom-4 right-4 flex flex-col gap-2">
              <Button
                variant="secondary"
                size="sm"
                className="h-9 w-9 p-0"
                onClick={handleZoomIn}
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="h-9 w-9 p-0"
                onClick={handleZoomOut}
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="h-9 w-9 p-0"
                onClick={resetView}
                title="Reset View"
              >
                <Maximize2 className="w-4 h-4" />
              </Button>
            </div>
            
            {/* Zoom Level Indicator */}
            <div className="absolute top-4 right-4 bg-card/80 backdrop-blur-sm px-3 py-1 rounded-md text-xs text-muted-foreground">
              {Math.round(zoom * 100)}%
            </div>
          </>
        ) : (
          <div className="flex items-center justify-center h-full">
            <Card className="p-8 max-w-md text-center">
              <div className="text-4xl mb-4">🔍</div>
              <h3 className="text-xl font-semibold mb-2">No {viewMode === 'forward' ? 'Clusters' : 'Funding Sources'} Found</h3>
              <p className="text-sm text-muted-foreground">
                {viewMode === 'forward' 
                  ? 'This address has not deposited funds to any known exchanges.'
                  : 'This address has not received funds from any known exchanges.'}
              </p>
              {viewMode === 'forward' && hasBackward && (
                <Button 
                  variant="outline" 
                  className="mt-4"
                  onClick={() => setViewMode('backward')}
                >
                  View Backward Analysis
                </Button>
              )}
              {viewMode === 'backward' && hasForward && (
                <Button 
                  variant="outline" 
                  className="mt-4"
                  onClick={() => setViewMode('forward')}
                >
                  View Forward Analysis
                </Button>
              )}
            </Card>
          </div>
        )}
      </div>

      {/* Right Sidebar - Statistics */}
      <div className="w-80 border-l border-border bg-card/30 p-4 overflow-y-auto">
        <Card className="p-4 bg-card border-border">
          <h3 className="font-semibold mb-4">Analysis Summary</h3>
          
          <div className="space-y-4">
            <div>
              <div className="text-xs text-muted-foreground mb-1">Address Type</div>
              <Badge variant="outline">{data.address_info.description}</Badge>
            </div>

            <div>
              <div className="text-xs text-muted-foreground mb-1">Analyzed Address</div>
              <div className="text-xs font-mono break-all">{address}</div>
            </div>

            {viewMode === 'forward' && data.forward_clustering && (
              <>
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Clusters Found</div>
                  <div className="text-2xl font-bold">{data.forward_clustering.cluster_count}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Total Related Users</div>
                  <div className="text-lg font-semibold">
                    {data.forward_clustering.clusters.reduce((sum, c) => sum + c.cluster_size, 0)}
                  </div>
                </div>
              </>
            )}

            {viewMode === 'backward' && data.backward_clustering && (
              <>
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Funding Sources</div>
                  <div className="text-2xl font-bold">{data.backward_clustering.source_count}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Total Received</div>
                  <div className="text-lg font-semibold">
                    {data.backward_clustering.sources.reduce((sum, s) => sum + s.total_amount, 0).toFixed(4)} ETH
                  </div>
                </div>
              </>
            )}
          </div>
        </Card>

        {/* Selected Bubble Info */}
        {selectedBubble && (
          <Card className={`p-4 border-border mt-4 ${
            selectedBubble.metadata?.is_analyzed 
              ? 'bg-gradient-to-br from-amber-500/10 to-orange-500/10 border-amber-500/50' 
              : 'bg-card'
          }`}>
            {selectedBubble.metadata?.is_analyzed && (
              <div className="mb-2 flex items-center gap-2">
                <Badge className="bg-amber-500 text-white">Main Address</Badge>
              </div>
            )}
            <h3 className="font-semibold mb-3 text-sm">Selected Node</h3>
            <div className="space-y-2 text-xs">
              <div>
                <span className="text-muted-foreground">Type: </span>
                <span className="font-semibold capitalize">{selectedBubble.type}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Address: </span>
                <div className="font-mono text-xs break-all mt-1">
                  {selectedBubble.metadata?.address || selectedBubble.label}
                </div>
              </div>
              {selectedBubble.metadata?.cluster_size && (
                <div>
                  <span className="text-muted-foreground">Cluster Size: </span>
                  <span className="font-semibold">{selectedBubble.metadata.cluster_size}</span>
                </div>
              )}
              {selectedBubble.metadata?.transaction_count && (
                <div>
                  <span className="text-muted-foreground">Transactions: </span>
                  <span className="font-semibold">{selectedBubble.metadata.transaction_count}</span>
                </div>
              )}
              {selectedBubble.metadata?.total_volume !== undefined && (
                <div>
                  <span className="text-muted-foreground">Total Volume: </span>
                  <span className="font-semibold">{selectedBubble.metadata.total_volume.toFixed(4)} ETH</span>
                </div>
              )}
              {selectedBubble.metadata?.total_received !== undefined && (
                <div>
                  <span className="text-muted-foreground">Total Received: </span>
                  <span className="font-semibold">{selectedBubble.metadata.total_received.toFixed(4)} ETH</span>
                </div>
              )}
              {selectedBubble.metadata?.total_amount !== undefined && (
                <div>
                  <span className="text-muted-foreground">Total Amount: </span>
                  <span className="font-semibold">{selectedBubble.metadata.total_amount.toFixed(4)} ETH</span>
                </div>
              )}
              {selectedBubble.metadata?.total_eth !== undefined && (
                <div>
                  <span className="text-muted-foreground">Total ETH: </span>
                  <span className="font-semibold">{selectedBubble.metadata.total_eth.toFixed(4)} ETH</span>
                </div>
              )}
              {selectedBubble.metadata?.top_token && (
                <div>
                  <span className="text-muted-foreground">Top Token: </span>
                  <span className="font-semibold">
                    {selectedBubble.metadata.top_token.amount_formatted} {selectedBubble.metadata.top_token.symbol}
                  </span>
                </div>
              )}
              {selectedBubble.metadata?.all_tokens && selectedBubble.metadata.all_tokens.length > 1 && (
                <div>
                  <span className="text-muted-foreground">All Tokens ({selectedBubble.metadata.all_tokens.length}): </span>
                  <div className="mt-1 space-y-1">
                    {selectedBubble.metadata.all_tokens.map((token, idx) => (
                      <div key={idx} className="text-xs flex items-center justify-between bg-muted/20 rounded px-2 py-0.5">
                        <span className="font-medium">{token.symbol}</span>
                        <span className="text-muted-foreground">{token.amount_formatted}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {selectedBubble.metadata?.token_count !== undefined && selectedBubble.metadata.token_count > 0 && (
                <div>
                  <span className="text-muted-foreground">Token Transactions: </span>
                  <span className="font-semibold">{selectedBubble.metadata.token_count}</span>
                </div>
              )}
              {selectedBubble.metadata?.name && (
                <div>
                  <span className="text-muted-foreground">Name: </span>
                  <span className="font-semibold">{selectedBubble.metadata.name}</span>
                </div>
              )}
              {selectedBubble.metadata?.label && !selectedBubble.metadata?.name && (
                <div>
                  <span className="text-muted-foreground">Label: </span>
                  <span className="font-semibold">{selectedBubble.metadata.label}</span>
                </div>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
};

export default EOAClusteringView;

