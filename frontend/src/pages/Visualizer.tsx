/**
 * Visualizer Page - Routes to appropriate view based on address type
 * Handles EOA clustering, Token analysis, and other contract types
 */

import { Link, Activity } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AnalysisResult } from "@/services/api";
import EOAClusteringView from "@/components/visualizer/EOAClusteringView";
import TokenAnalysisView from "@/components/visualizer/TokenAnalysisView";

const Visualizer = () => {
  const navigate = useNavigate();
  const location = useLocation();
  
  // Get analysis data from navigation state
  const analysisData = location.state?.analysisData as AnalysisResult | undefined;
  const address = location.state?.address as string | undefined;

  // Render content based on data availability and type
  const renderContent = () => {
    // No data - redirect to home or show empty state
    if (!analysisData || !address) {
      return (
        <div className="flex-1 flex items-center justify-center">
          <Card className="p-8 max-w-md text-center">
            <div className="text-4xl mb-4">🔍</div>
            <h3 className="text-xl font-semibold mb-2">No Analysis Data</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Please enter an address on the home page to start analysis.
            </p>
            <Button onClick={() => navigate('/')}>
              Go to Home
            </Button>
          </Card>
        </div>
      );
    }

    // Route based on address type
    switch (analysisData.address_type) {
      case 'eoa':
        // EOA - Show clustering visualization
        return <EOAClusteringView data={analysisData} address={address} />;
      
      case 'token_contract':
        // Token - Show placeholder (future implementation)
        return <TokenAnalysisView data={analysisData} address={address} />;
      
      case 'other_contract':
        // Other contract types
        return (
          <div className="flex-1 flex items-center justify-center">
            <Card className="p-8 max-w-md text-center">
              <div className="text-4xl mb-4">📜</div>
              <h3 className="text-xl font-semibold mb-2">Smart Contract Detected</h3>
              <p className="text-sm text-muted-foreground mb-4">
                {analysisData.address_info.description}
              </p>
              <div className="space-y-2 text-sm mb-4">
                <div className="text-left">
                  <span className="text-muted-foreground">Contract Name: </span>
                  <span className="font-semibold">{analysisData.address_info.contract_name}</span>
                </div>
                <div className="text-left">
                  <span className="text-muted-foreground">Address: </span>
                  <span className="font-mono text-xs break-all">{address}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => navigate('/')}>
                  Back to Home
                </Button>
                <Button onClick={() => window.open(`https://etherscan.io/address/${address}`, '_blank')}>
                  View on Etherscan
                </Button>
              </div>
            </Card>
          </div>
        );
      
      default:
        return (
          <div className="flex-1 flex items-center justify-center">
            <Card className="p-8 max-w-md text-center">
              <div className="text-4xl mb-4">❓</div>
              <h3 className="text-xl font-semibold mb-2">Unknown Address Type</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Unable to determine the type of this address.
              </p>
              <Button onClick={() => navigate('/')}>
                Back to Home
              </Button>
            </Card>
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Navigation */}
      <nav className="sticky top-0 z-50 border-b border-border bg-card/80 backdrop-blur-lg">
        <div className="px-6 py-3 flex items-center justify-between gap-4">
          {/* Left: Brand */}
          <div 
            className="flex items-center gap-2 cursor-pointer flex-shrink-0"
            onClick={() => navigate("/")}
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-glow flex items-center justify-center">
              <Activity className="w-5 h-5 text-background" />
            </div>
            <span className="text-xl font-bold bg-gradient-glow bg-clip-text text-transparent">
              FlowSphere
            </span>
          </div>

          {/* Right: Token Info & Actions */}
          {analysisData && address && (
            <div className="flex items-center gap-4 flex-shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-lg">
                  {analysisData.address_type === 'eoa' ? '👤' : 
                   analysisData.address_type === 'token_contract' ? '🪙' : '📜'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">
                      {analysisData.address_type === 'eoa' ? 'EOA' :
                       analysisData.address_type === 'token_contract' ? 
                       (analysisData.token_info?.symbol || 'Token') : 'Contract'}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {address.substring(0, 6)}...{address.substring(38)}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {analysisData.address_type === 'eoa' ? 'Wallet Address' :
                     analysisData.address_type === 'token_contract' ? 
                     (analysisData.token_info?.name || 'Token Contract') : 
                     (analysisData.address_info.contract_name || 'Smart Contract')}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button 
                  variant="ghost" 
                  size="sm" 
                  className="h-8 gap-2"
                  onClick={() => navigator.clipboard.writeText(address)}
                >
                  <span className="text-xs">Copy</span>
                </Button>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  className="h-8 w-8 p-0"
                  onClick={() => window.open(`https://etherscan.io/address/${address}`, '_blank')}
                >
                  <Link className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </nav>

      {/* Main Content - Route to appropriate view */}
      {renderContent()}
    </div>
  );
};

export default Visualizer;
