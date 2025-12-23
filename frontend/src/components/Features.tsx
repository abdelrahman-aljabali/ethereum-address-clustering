import { Card } from "@/components/ui/card";
import { Network, Filter, TrendingUp } from "lucide-react";

const features = [
  {
    icon: Network,
    title: "Deposit Clustering",
    description: "Identify deposit addresses and find related users who sent funds to the same exchange deposit wallets. Discover hidden connections through shared deposit patterns.",
    color: "text-secondary",
  },
  {
    icon: Filter,
    title: "Smart Filtering",
    description: "Automatically filters out smart contracts, high-activity addresses, and services' addresses. Only shows real user wallets (EOAs) for accurate clustering results.",
    color: "text-accent",
  },
  {
    icon: TrendingUp,
    title: "Exchange Detection",
    description: "Detects 600+ known exchange addresses and identifies when deposit addresses forward funds to exchanges.",
    color: "text-primary",
  },
];

const Features = () => {
  return (
    <section id="features" className="py-20 px-4 relative overflow-hidden">
      {/* Background gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-primary/5 to-transparent"></div>

      <div className="container mx-auto relative z-10">
        <div className="text-center mb-16 animate-fade-in">
          <h2 className="text-4xl md:text-5xl font-bold mb-4">
            Powerful <span className="bg-gradient-glow bg-clip-text text-transparent">Features</span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Everything you need to analyze Ethereum address clustering, track fund origins, and visualize transaction networks
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((feature, index) => (
            <Card
              key={index}
              className="p-6 bg-card/50 backdrop-blur-sm border-border hover:border-primary/50 transition-all duration-300 hover:shadow-glow animate-fade-in"
              style={{ animationDelay: `${index * 0.1}s` }}
            >
              <div className={`w-12 h-12 rounded-lg bg-gradient-glow flex items-center justify-center mb-4`}>
                <feature.icon className="w-6 h-6 text-background" />
              </div>
              <h3 className="text-xl font-semibold mb-2">{feature.title}</h3>
              <p className="text-muted-foreground">{feature.description}</p>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Features;
