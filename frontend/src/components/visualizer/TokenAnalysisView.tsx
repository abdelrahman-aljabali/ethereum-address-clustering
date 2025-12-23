/**
 * Token Analysis View (Placeholder for v2.0)
 * Will display token holder distribution and flow analysis
 */

import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { AnalysisResult } from "@/services/api";

interface TokenAnalysisViewProps {
  data: AnalysisResult;
  address: string;
}

const TokenAnalysisView = ({ data, address }: TokenAnalysisViewProps) => {
  const navigate = useNavigate();
  const tokenInfo = data.token_info || data.address_info.token_info;

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <Card className="p-8 max-w-2xl">
        <div className="text-center mb-6">
          <Badge className="mb-4 bg-primary/10 text-primary">Coming Soon in v2.0</Badge>
          <h2 className="text-3xl font-bold mb-2">Token Analysis</h2>
          <p className="text-muted-foreground">
            Comprehensive token holder distribution and flow analysis will be available soon.
          </p>
        </div>

        <div className="bg-muted/30 rounded-lg p-6 mb-6">
          <h3 className="font-semibold mb-4">Token Detected</h3>
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Name:</span>
              <span className="font-semibold">{tokenInfo?.name || 'Unknown'}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Symbol:</span>
              <Badge variant="outline">{tokenInfo?.symbol || '?'}</Badge>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Decimals:</span>
              <span className="font-mono text-sm">{tokenInfo?.decimals || '18'}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Contract:</span>
              <span className="font-mono text-xs truncate max-w-xs">{address}</span>
            </div>
          </div>
        </div>

        <div className="bg-card/50 rounded-lg p-6 mb-6">
          <h3 className="font-semibold mb-3">Planned Features</h3>
          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <div className="text-primary mt-1">📊</div>
              <div>
                <div className="font-medium text-sm">Holder Distribution</div>
                <div className="text-xs text-muted-foreground">Top holders, whale identification, concentration metrics</div>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <div className="text-primary mt-1">🔄</div>
              <div>
                <div className="font-medium text-sm">Transfer Flow Analysis</div>
                <div className="text-xs text-muted-foreground">Visualize token movements between addresses</div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <Button 
            variant="outline" 
            className="flex-1"
            onClick={() => navigate('/')}
          >
            Back to Home
          </Button>
          <Button 
            variant="default" 
            className="flex-1"
            onClick={() => window.open(`https://etherscan.io/token/${address}`, '_blank')}
          >
            View on Etherscan
          </Button>
        </div>

        <div className="mt-6 text-center">
          <p className="text-xs text-muted-foreground">
            Stay tuned for updates!
          </p>
        </div>
      </Card>
    </div>
  );
};

export default TokenAnalysisView;

