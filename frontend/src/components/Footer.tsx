import { Activity } from "lucide-react";

const Footer = () => {
  return (
    <footer id="about" className="py-12 px-4 border-t border-border bg-card/30 backdrop-blur-sm">
      <div className="container mx-auto">
        <div className="flex flex-col items-center text-center space-y-6">
          <div>
            <div className="flex items-center gap-2 mb-4 justify-center">
              <div className="w-8 h-8 rounded-lg bg-gradient-glow flex items-center justify-center">
                <Activity className="w-5 h-5 text-background" />
              </div>
              <span className="text-xl font-bold bg-gradient-glow bg-clip-text text-transparent">
                FlowSphere
              </span>
            </div>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Advanced blockchain visualization platform for Token Analysis, Ethereum address clustering and fund origin tracking.
            </p>
          </div>

          <div className="pt-6 border-t border-border w-full max-w-2xl">
            <p className="text-sm text-muted-foreground mb-2">
            A research project by <span className="font-semibold text-foreground">Abdelrahman Aljabali</span> supervised by <span className="font-semibold text-foreground">Mario Oettler</span> at{" "}
              <a 
                href="https://blockchain.hs-mittweida.de/" 
                target="_blank" 
                rel="noopener noreferrer"
                className="font-semibold text-foreground hover:text-primary transition-colors"
              >
                Blockchain Competence Center Mittweida
              </a>
            </p>
            <p className="text-xs text-muted-foreground/80">
              &copy; 2025 Blockchain Competence Center Mittweida. All rights reserved.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
