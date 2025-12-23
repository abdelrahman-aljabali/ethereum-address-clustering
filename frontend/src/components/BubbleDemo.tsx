import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Eye, Filter, ArrowRight, ArrowLeft } from "lucide-react";

interface Bubble {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  amount: string;
  percentage: string;
  connections: string[];
  label?: string;
}

type AnalysisMode = 'funding' | 'deposit' | 'token';

const BubbleDemo = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedBubble, setSelectedBubble] = useState<Bubble | null>(null);
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('token');

  // Mock data for different analysis modes
  const getBubbles = (): Bubble[] => {
    if (analysisMode === 'token') {
      return [
        { id: "1", x: 400, y: 300, radius: 80, color: "rgba(168, 85, 247, 0.8)", amount: "1.2M", percentage: "12.0%", connections: ["2"], label: "Large Holder" },
        { id: "2", x: 550, y: 250, radius: 60, color: "rgba(34, 211, 238, 0.7)", amount: "850K", percentage: "8.5%", connections: ["1", "4"], label: "Medium Holder" },
        { id: "3", x: 300, y: 400, radius: 50, color: "rgba(236, 72, 153, 0.7)", amount: "620K", percentage: "6.2%", connections: [], label: "Small Holder" },
        { id: "4", x: 650, y: 350, radius: 45, color: "rgba(168, 85, 247, 0.7)", amount: "480K", percentage: "4.8%", connections: ["2"], label: "Small Holder" },
        { id: "5", x: 250, y: 250, radius: 40, color: "rgba(34, 211, 238, 0.6)", amount: "320K", percentage: "3.2%", connections: [], label: "Small Holder" },
      ];
    } else if (analysisMode === 'funding') {
      return [
        { id: "center", x: 450, y: 300, radius: 70, color: "rgba(251, 191, 36, 0.8)", amount: "Your Wallet", percentage: "100%", connections: ["1", "2", "3"], label: "Analyzed Address" },
        { id: "1", x: 300, y: 200, radius: 55, color: "rgba(34, 211, 238, 0.7)", amount: "2.5 ETH", percentage: "45%", connections: ["center"], label: "Binance" },
        { id: "2", x: 600, y: 200, radius: 50, color: "rgba(34, 211, 238, 0.7)", amount: "1.8 ETH", percentage: "32%", connections: ["center"], label: "Coinbase" },
        { id: "3", x: 450, y: 450, radius: 45, color: "rgba(34, 211, 238, 0.6)", amount: "1.2 ETH", percentage: "23%", connections: ["center"], label: "Kraken" },
      ];
    } else { // deposit - matching the exact image layout (zoomed out)
      // Scale down coordinates by 0.75 and adjust to center better
      const scale = 0.75;
      const offsetX = 120;
      const offsetY = 60;
      
      return [
        // Analyzed Address (center-left amber)
        { id: "center", x: 350 * scale + offsetX, y: 360 * scale + offsetY, radius: 45, color: "rgba(251, 191, 36, 0.8)", amount: "0x65d4...2363", percentage: "", connections: ["d1", "d3"], label: "Analyzed Address" },
        
        // Deposit Addresses (purple)
        { id: "d1", x: 260 * scale + offsetX, y: 150 * scale + offsetY, radius: 40, color: "rgba(168, 85, 247, 0.8)", amount: "0xc180...f35d", percentage: "", connections: ["center", "e1", "u1", "u2"], label: "Deposit Address" },
        { id: "d3", x: 630 * scale + offsetX, y: 440 * scale + offsetY, radius: 40, color: "rgba(168, 85, 247, 0.8)", amount: "0x7d14...9502", percentage: "", connections: ["center", "e3", "u7", "u8", "u9", "u10", "u11", "u12"], label: "Deposit Address" },
        
        // Related Users - Top cluster (connected to d1)
        { id: "u1", x: 240 * scale + offsetX, y: 250 * scale + offsetY, radius: 32, color: "rgba(236, 72, 153, 0.8)", amount: "0x65d4...", percentage: "", connections: ["d1"], label: "Related User" },
        { id: "u2", x: 330 * scale + offsetX, y: 210 * scale + offsetY, radius: 24, color: "rgba(236, 72, 153, 0.7)", amount: "0xaba2...", percentage: "", connections: ["d1"], label: "Related User" },
        
        // Related Users - Right cluster (connected to d3)
        { id: "u7", x: 580 * scale + offsetX, y: 260 * scale + offsetY, radius: 26, color: "rgba(236, 72, 153, 0.7)", amount: "0x0bf8...", percentage: "", connections: ["d3"], label: "Related User" },
        { id: "u8", x: 540 * scale + offsetX, y: 310 * scale + offsetY, radius: 32, color: "rgba(236, 72, 153, 0.8)", amount: "0x65d4...", percentage: "", connections: ["d3"], label: "Related User" },
        { id: "u9", x: 510 * scale + offsetX, y: 360 * scale + offsetY, radius: 24, color: "rgba(236, 72, 153, 0.7)", amount: "0x01d9...", percentage: "", connections: ["d3"], label: "Related User" },
        { id: "u10", x: 490 * scale + offsetX, y: 420 * scale + offsetY, radius: 22, color: "rgba(236, 72, 153, 0.7)", amount: "0xe529...", percentage: "", connections: ["d3"], label: "Related User" },
        { id: "u11", x: 530 * scale + offsetX, y: 480 * scale + offsetY, radius: 24, color: "rgba(236, 72, 153, 0.7)", amount: "0x5945...", percentage: "", connections: ["d3"], label: "Related User" },
        { id: "u12", x: 570 * scale + offsetX, y: 510 * scale + offsetY, radius: 22, color: "rgba(236, 72, 153, 0.6)", amount: "0xaa80...", percentage: "", connections: ["d3"], label: "Related User" },
        
        // Exchange Wallets (large cyan bubbles)
        { id: "e1", x: 200 * scale + offsetX, y: 60 * scale + offsetY, radius: 56, color: "rgba(34, 211, 238, 0.8)", amount: "Binance", percentage: "", connections: ["d1"], label: "Exchange" },
        { id: "e3", x: 760 * scale + offsetX, y: 450 * scale + offsetY, radius: 60, color: "rgba(34, 211, 238, 0.8)", amount: "KuCoin", percentage: "", connections: ["d3"], label: "Exchange" },
      ];
    }
  };

  const bubbles = getBubbles();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Set canvas size
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw connections
    bubbles.forEach((bubble) => {
      bubble.connections.forEach((connId) => {
        const connBubble = bubbles.find((b) => b.id === connId);
        if (connBubble) {
          ctx.beginPath();
          ctx.strokeStyle = "rgba(100, 116, 139, 0.3)";
          ctx.lineWidth = 2;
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
      ctx.fillStyle = bubble.color;
      ctx.fill();
      ctx.strokeStyle = bubble.color.replace(/0\.\d+/, "1");
      ctx.lineWidth = 2;
      ctx.stroke();

      // Draw text
      ctx.fillStyle = "white";
      ctx.font = "bold 14px Inter";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(bubble.amount, bubble.x, bubble.y);
    });
  }, [analysisMode, bubbles]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Check if click is inside any bubble
    const clicked = bubbles.find((bubble) => {
      const distance = Math.sqrt((x - bubble.x) ** 2 + (y - bubble.y) ** 2);
      return distance <= bubble.radius;
    });

    setSelectedBubble(clicked || null);
  };

  return (
    <section id="demo" className="py-20 px-4">
      <div className="container mx-auto">
        <div className="text-center mb-12 animate-fade-in">
          <h2 className="text-4xl md:text-5xl font-bold mb-4">
            Interactive <span className="bg-gradient-glow bg-clip-text text-transparent">Bubble Map</span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Explore different analysis modes and click on bubbles to see details
          </p>
        </div>

        {/* Analysis Mode Tabs */}
        <div className="flex justify-center gap-3 mb-8 flex-wrap">
          <Button
            variant={analysisMode === 'funding' ? 'default' : 'outline'}
            onClick={() => { setAnalysisMode('funding'); setSelectedBubble(null); }}
            className="h-auto py-4 px-6"
          >
            <div className="flex items-center gap-3">
              <ArrowLeft className="w-5 h-5" />
              <div className="text-left">
                <div className="font-semibold">Funding Sources</div>
                <div className="text-xs font-normal opacity-80">
                  Incoming funding from exchanges
                </div>
              </div>
            </div>
          </Button>
          
          <Button
            variant={analysisMode === 'deposit' ? 'default' : 'outline'}
            onClick={() => { setAnalysisMode('deposit'); setSelectedBubble(null); }}
            className="h-auto py-4 px-6"
          >
            <div className="flex items-center gap-3">
              <ArrowRight className="w-5 h-5" />
              <div className="text-left">
                <div className="font-semibold">Deposit Clusters</div>
                <div className="text-xs font-normal opacity-80">
                  Outgoing deposits to exchanges
                </div>
              </div>
            </div>
          </Button>
          
          <Button
            variant={analysisMode === 'token' ? 'default' : 'outline'}
            onClick={() => { setAnalysisMode('token'); setSelectedBubble(null); }}
            className="h-auto py-4 px-6 relative"
          >
            <div className="flex items-center gap-3">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="8" strokeWidth="2"/>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v12m-6-6h12"/>
              </svg>
              <div className="text-left">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Token Analysis</span>
                  <Badge className="bg-cyan-500/20 text-cyan-400 border-cyan-500/30 hover:bg-cyan-500/30 text-[10px] px-2 py-0.5 font-semibold animate-pulse">
                    Coming Soon
                  </Badge>
                </div>
                <div className="text-xs font-normal opacity-80">
                  Token holder distribution
                </div>
              </div>
            </div>
          </Button>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <Card className="p-6 bg-card/50 backdrop-blur-sm border-border">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="bg-secondary/20 text-secondary">
                    DEMO
                  </Badge>
                  <span className="text-sm text-muted-foreground">Last updated: 2 hours ago</span>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm">
                    <Filter className="w-4 h-4 mr-2" />
                    Filter
                  </Button>
                  <Button variant="outline" size="sm">
                    <Eye className="w-4 h-4 mr-2" />
                    View
                  </Button>
                </div>
              </div>

              <div className="relative bg-background/50 rounded-lg overflow-hidden border border-border">
                <canvas
                  ref={canvasRef}
                  onClick={handleCanvasClick}
                  className="w-full h-[500px] cursor-pointer"
                />
                {analysisMode === 'token' && (
                  <div className="absolute top-4 right-4 z-10">
                    <Badge className="bg-cyan-500/90 text-white border-cyan-400/50 hover:bg-cyan-500 text-xs px-3 py-1.5 font-semibold shadow-lg animate-pulse">
                      Coming Soon
                    </Badge>
                  </div>
                )}
              </div>
            </Card>
          </div>

          <div className="space-y-6">
            {selectedBubble ? (
              <Card className="p-6 bg-card/50 backdrop-blur-sm border-border animate-fade-in">
                <h3 className="text-lg font-semibold mb-4">
                  {analysisMode === 'token' ? 'Holder Details' : 
                   analysisMode === 'funding' ? 'Funding Source' : 
                   'Address Details'}
                </h3>
                <div className="space-y-4">
                  {selectedBubble.label && (
                    <div>
                      <Badge variant="outline" className="mb-2">{selectedBubble.label}</Badge>
                    </div>
                  )}
                  <div>
                    <div className="text-sm text-muted-foreground mb-1">
                      {analysisMode === 'token' ? 'Address' : 'Name'}
                    </div>
                    <div className="text-sm font-mono bg-background/50 px-3 py-2 rounded">
                      {analysisMode === 'token' 
                        ? `0x${selectedBubble.id}abc...def${selectedBubble.id}`
                        : selectedBubble.amount}
                    </div>
                  </div>
                  <div>
                    <div className="text-sm text-muted-foreground mb-1">
                      {analysisMode === 'token' ? 'Amount Held' : 'Amount'}
                    </div>
                    <div className="text-2xl font-bold">
                      {analysisMode === 'token' ? selectedBubble.amount : selectedBubble.percentage || 'N/A'}
                    </div>
                  </div>
                  {analysisMode === 'token' && selectedBubble.percentage && (
                    <div>
                      <div className="text-sm text-muted-foreground mb-1">% of Supply</div>
                      <div className="text-xl font-semibold text-primary">{selectedBubble.percentage}</div>
                    </div>
                  )}
                  <div>
                    <div className="text-sm text-muted-foreground mb-1">Connections</div>
                    <div className="text-lg">
                      {selectedBubble.connections.length} 
                      {analysisMode === 'token' ? ' holders' : 
                       analysisMode === 'funding' ? ' addresses' : 
                       ' connections'}
                    </div>
                  </div>
                </div>
              </Card>
            ) : (
              <Card className="p-6 bg-card/50 backdrop-blur-sm border-border">
                <div className="text-center py-12">
                  <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                    <Eye className="w-8 h-8 text-muted-foreground" />
                  </div>
                  <h3 className="text-lg font-semibold mb-2">Select a Bubble</h3>
                  <p className="text-sm text-muted-foreground">
                    Click on any bubble to view holder details and connections
                  </p>
                </div>
              </Card>
            )}

            <Card className="p-6 bg-card/50 backdrop-blur-sm border-border">
              <h3 className="text-lg font-semibold mb-4">Legend</h3>
              <div className="space-y-3">
                {analysisMode === 'token' ? (
                  <>
                    <div className="flex items-center gap-3">
                      <div className="w-4 h-4 rounded-full" style={{ background: 'rgba(168, 85, 247, 0.8)' }}></div>
                      <span className="text-sm text-muted-foreground">Large Holder</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-4 h-4 rounded-full" style={{ background: 'rgba(34, 211, 238, 0.7)' }}></div>
                      <span className="text-sm text-muted-foreground">Medium Holder</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-4 h-4 rounded-full" style={{ background: 'rgba(236, 72, 153, 0.7)' }}></div>
                      <span className="text-sm text-muted-foreground">Small Holder</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-3">
                      <div className="w-4 h-4 rounded-full" style={{ background: 'rgba(251, 191, 36, 0.8)' }}></div>
                      <span className="text-sm text-muted-foreground">Analyzed Address</span>
                    </div>
                    {analysisMode === 'deposit' && (
                      <>
                        <div className="flex items-center gap-3">
                          <div className="w-4 h-4 rounded-full" style={{ background: 'rgba(168, 85, 247, 0.7)' }}></div>
                          <span className="text-sm text-muted-foreground">Deposit Address</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="w-4 h-4 rounded-full" style={{ background: 'rgba(236, 72, 153, 0.7)' }}></div>
                          <span className="text-sm text-muted-foreground">Related Users</span>
                        </div>
                      </>
                    )}
                    <div className="flex items-center gap-3">
                      <div className="w-4 h-4 rounded-full" style={{ background: 'rgba(34, 211, 238, 0.7)' }}></div>
                      <span className="text-sm text-muted-foreground">
                        {analysisMode === 'funding' ? 'Funding Exchange' : 'Exchange Wallet'}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-center gap-3">
                  <div className="w-12 h-0.5 bg-muted-foreground/40"></div>
                  <span className="text-sm text-muted-foreground">Connection</span>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </section>
  );
};

export default BubbleDemo;
