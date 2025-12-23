# FlowSphere

**Advanced blockchain visualization platform for Ethereum address clustering and fund origin tracking.**

A research project by Abdelrahman Aljabali supervised by Mario Oettler at [Blockchain Competence Center Mittweida](https://blockchain.hs-mittweida.de/)

## 🖼️ Screenshots

### Landing Page
![FlowSphere Interface](frontend/src/img/interface.png)

### Clustering Visualization
![Cluster Results](frontend/src/img/cluster_results.png)

---

## 🚀 Quick Start

### Prerequisites
- Docker & Docker Compose ([Get Docker Desktop](https://www.docker.com/products/docker-desktop))
- Etherscan API Key ([Get one free](https://etherscan.io/apis))

### Setup & Run

1. **Clone the repository**
   ```bash
   git clone <repo-url>
   cd deposit-clustering
   ```

2. **Configure environment variables**
   ```bash
   cp env.example .env
   # Edit .env and add your ETHERSCAN_API_KEY
   ```

3. **Start with Docker Compose**
   ```bash
   docker-compose up --build
   ```
   *First build takes 5-10 minutes. Wait for "Backend is healthy" message.*

4. **Access the application**
   - 🎨 **Frontend**: http://localhost
   - 🔌 **Backend API**: http://localhost:5001
   - ❤️ **Health Check**: http://localhost:5001/health


---

## 📁 Project Structure

```
deposit-clustering/
├── backend/                          # Python Flask API
│   ├── api/                          # API routes & services
│   │   ├── app.py                   # Main Flask application
│   │   └── services/                # Business logic
│   ├── etherscan_deposit_clustering.py  # Core clustering algorithm
│   ├── collected_addresses.csv      # Exchange addresses database
│   ├── requirements.txt             # Python dependencies
│   └── Dockerfile                   # Backend container
│
├── frontend/                        # React + TypeScript UI
│   ├── src/
│   │   ├── components/              # Reusable UI components
│   │   ├── pages/                   # Page components
│   │   ├── services/                # API client
│   │   └── utils/                   # Helper functions
│   ├── Dockerfile                   # Frontend container
│   └── nginx.conf                   # Production web server config
│
├── docker-compose.yml               # Multi-container orchestration
├── .env                             # Environment variables (create from env.example)
└── README.md                        # This file
```

---

## 🔧 Development

### Backend (Local)
```bash
cd backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
python api/app.py
```

### Frontend (Local)
```bash
cd frontend
npm install
npm run dev
```

---

## 🐳 Docker Commands

```bash
# Build and start all services
docker-compose up --build

# Start in detached mode
docker-compose up -d

# View logs
docker-compose logs -f

# Backend logs
docker logs flowsphere-backend -f

# Stop all services
docker-compose down

# Rebuild a specific service
docker-compose build backend
docker-compose build frontend

# Remove all containers and volumes
docker-compose down -v



---

## 🌐 API Endpoints

### Health Check
```bash
GET /health
```

### Detect Address Type
```bash
GET /api/detect?address=0x...
```

### Analyze Address
```bash
GET /api/analyze?address=0x...
```

---

## 📊 Features

- **Ethereum Address Clustering**: Analyze transaction patterns and cluster related addresses
- **Fund Origin Tracking**: Trace the source of funds through the blockchain
- **Interactive Visualization**: Zoom, pan, and explore address relationships with an intuitive bubble graph interface
- **Real-time Updates**: Get the latest blockchain data from Etherscan API
- **Token Analysis** *(Coming Soon)*: Comprehensive token holder network analysis

### Visualization Features
- **Color-coded Nodes**: 
  - 🟡 Yellow: Analyzed Address
  - 🟣 Purple: Deposit Addresses
  - 🔵 Cyan: Exchange Wallets
  - 🩷 Pink: Related Users
- **Interactive Graph**: Click nodes to view detailed information, zoom and pan to explore connections
- **Cluster Analysis**: View deposit addresses, related users, and exchange forwarding patterns

---

## 🛠️ Technology Stack

**Backend:**
- Python 3.11
- Flask (REST API)
- Etherscan API
- Gunicorn (Production server)

**Frontend:**
- React 18 + TypeScript
- Vite (Build tool)
- TailwindCSS + Shadcn UI
- HTML5 Canvas (Visualization)

**DevOps:**
- Docker & Docker Compose
- Nginx (Production)

---

## 📝 Environment Variables

Create a `.env` file from `env.example`:

```env
# Environment Configuration for FlowSphere

# Etherscan API Configuration
ETHERSCAN_API_KEY=your_etherscan_api_key_here
CHAIN_ID=1

# Backend Configuration
FLASK_ENV=production
DEBUG=False
PORT=5001

# Frontend Configuration  
VITE_API_URL=http://localhost:5001
CSV_FILE=collected_addresses.csv
```

---

## 📄 License

© 2025 A research project by Abdelrahman Aljabali supervised by Mario Oettler at Blockchain Competence Center Mittweida. All rights reserved.

