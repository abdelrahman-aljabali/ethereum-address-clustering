import { useState, useEffect, useRef } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useNavigate } from "react-router-dom";
import { analyzeAddress, isValidAddress } from "@/services/api";
import { useToast } from "@/hooks/use-toast";

const Hero = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [address, setAddress] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [elapsedTime, setElapsedTime] = useState(0);
  const startTimeRef = useRef<number | null>(null);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Format time as "Xm Ys" or "Xs"
  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  };

  // Timer effect
  useEffect(() => {
    if (isLoading && startTimeRef.current) {
      timerIntervalRef.current = setInterval(() => {
        const now = Date.now();
        const elapsed = Math.floor((now - startTimeRef.current!) / 1000);
        setElapsedTime(elapsed);
      }, 1000);
    } else {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      setElapsedTime(0);
    }

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
    };
  }, [isLoading]);

  const handleExplore = async () => {
    // Validate address format
    if (!address.trim()) {
      toast({
        title: "Error",
        description: "Please enter an Ethereum address",
        variant: "destructive",
      });
      return;
    }

    if (!isValidAddress(address)) {
      toast({
        title: "Invalid Address",
        description: "Please enter a valid Ethereum address (0x...)",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    startTimeRef.current = Date.now();
    setElapsedTime(0);

    // Show info toast for long-running analysis
    toast({
      title: "Analysis Started",
      description: "Analyzing address... This may take several minutes for addresses with many transactions.",
      duration: 5000,
    });

    try {
      // Call analysis API
      console.log("Analyzing address:", address);
      const result = await analyzeAddress(address, 'both');
      
      console.log("Analysis complete:", result);

      // Navigate to visualizer with results
      navigate('/visualizer', { 
        state: { 
          analysisData: result,
          address: address
        } 
      });

    } catch (error) {
      console.error("Analysis error:", error);
      toast({
        title: "Analysis Failed",
        description: error instanceof Error ? error.message : "Unknown error occurred. Please check that the backend is running and try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
      startTimeRef.current = null;
      setElapsedTime(0);
    }
  };

  return (
    <section className="min-h-screen flex items-center justify-center relative overflow-hidden pt-20">
      {/* Animated background elements */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/20 rounded-full blur-3xl animate-float"></div>
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-secondary/20 rounded-full blur-3xl animate-float" style={{ animationDelay: '2s' }}></div>
        <div className="absolute top-1/2 left-1/2 w-96 h-96 bg-accent/20 rounded-full blur-3xl animate-float" style={{ animationDelay: '4s' }}></div>
      </div>

      <div className="container mx-auto px-4 z-10">
        <div className="max-w-4xl mx-auto text-center space-y-8 animate-fade-in">
          <h1 className="text-5xl md:text-7xl font-bold leading-tight">
            Ethereum Address
            <br />
            <span className="bg-gradient-glow bg-clip-text text-transparent">
              Clustering Analysis
            </span>
          </h1>

          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Everything you need to analyze Ethereum address clustering, track fund origins, and visualize transaction networks.
          </p>

          <div className="max-w-2xl mx-auto">
            <div className="flex flex-col sm:flex-row gap-4 p-2 bg-card/50 backdrop-blur-sm rounded-2xl border border-border shadow-card">
              <div className="flex-1 relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <Input 
                  placeholder="Search by Ethereum address..." 
                  className="pl-12 bg-background/50 border-border h-12"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && !isLoading && handleExplore()}
                  disabled={isLoading}
                />
              </div>
            <Button 
              size="lg" 
              className="bg-primary hover:bg-primary/90 h-12 px-8"
              onClick={handleExplore}
              disabled={isLoading}
            >
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <span className="animate-pulse">⏳</span> 
                  <span>Analyzing (may take up to 30 minutes)</span>
                  <span className="text-xs font-mono bg-background/50 px-2 py-1 rounded border border-border">
                    {formatTime(elapsedTime)}
                  </span>
                  <span className="flex">
                    <span className="loading-dot-1">.</span>
                    <span className="loading-dot-2">.</span>
                    <span className="loading-dot-3">.</span>
                  </span>
                </span>
              ) : (
                "Explore"
              )}
            </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 pt-8">
            <div className="text-center">
              <div className="text-xl font-semibold text-foreground">Clustering</div>
              <div className="text-xs text-muted-foreground">Address Analysis</div>
            </div>
            <div className="w-px h-12 bg-border"></div>
            <div className="text-center">
              <div className="text-xl font-semibold text-foreground">Real-time</div>
              <div className="text-xs text-muted-foreground">Data Updates</div>
            </div>
            <div className="w-px h-12 bg-border"></div>
            <div className="text-center">
              <div className="text-xl font-semibold text-foreground">Fund Origin</div>
              <div className="text-xs text-muted-foreground">Tracking</div>
            </div>
            <div className="w-px h-12 bg-border"></div>
            <div className="text-center">
              <div className="flex items-center justify-center gap-2 mb-1">
                <div className="text-xl font-semibold text-foreground">Token Analysis</div>
                <Badge variant="secondary" className="text-xs">Coming Soon</Badge>
              </div>
              <div className="text-xs text-muted-foreground">Advanced Analytics</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Hero;
