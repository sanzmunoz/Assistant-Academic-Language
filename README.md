# LinguaPro - Intelligent Language Academy Assistant

This project is an AI-powered assistant designed for "LinguaPro," a Colombian language academy. It automates responses to frequently asked questions about schedules, pricing, levels, and enrollments using a **RAG (Retrieval-Augmented Generation)** architecture. It integrates with Telegram and n8n to provide a seamless user experience while maintaining brand tone and cost efficiency.

## Architecture

The system follows a modular RAG workflow:

1.  **Ingestion:** Business documents (.md) are processed, split into chunks with overlap, and converted into vector embeddings.
2.  **Storage:** Embeddings are stored in **Pinecone** (Vector Database) for semantic search.
3.  **Retrieval:** When a user asks a question, the system searches Pinecone for the most relevant context.
4.  **Augmentation & Generation:** The retrieved context is sent to **OpenAI (GPT-4o-mini)** with a specific system prompt to generate a factual, brand-aligned response.
5.  **Human Escalation:** If the query is out of scope or similarity is low, the system automatically escalates the case to a human agent.
6.  **Optimization:** Frequently asked questions are cached in memory to reduce API costs.

---

## Project Structure

```text
.
├── config/
│   └── pinecone.js            # Pinecone client and index configuration
├── data/
│   └── documents/             # Raw business knowledge (.md)
│       ├── horarios.md
│       ├── informacion_general.md
│       └── precios.md
├── n8n/
│   └── linguapro_n8n_flow.json # n8n workflow for automation (Telegram entry point)
├── scripts/
│   └── ingest-documents.js    # Data ingestion script
├── src/
│   ├── index.js               # Entry point (Express server)
│   ├── middleware/
│   │   └── auth.js            # API key authentication (x-api-key header)
│   ├── modules/               # Core RAG components
│   │   ├── chunking.js        # Text splitting logic
│   │   ├── embedding.js       # OpenAI embedding wrapper
│   │   └── vectorStore.js     # Vector DB adapters (Pinecone/In-Memory)
│   ├── routes/                # Express API routes
│   │   ├── ingest.js          # Document ingestion endpoint
│   │   └── webhook.js         # Generic API webhook (Telegram arrives via n8n)
│   └── services/
│       └── ragService.js      # Main RAG & Business logic
├── .env                       # Environment variables (secret)
├── .env.example               # Template for environment variables
├── Dockerfile                 # Production container image
├── render.yaml                # Render Blueprint deployment config
├── package.json               # Dependencies and scripts
└── README.md                  # Project documentation
```

---

## Features

*   **Multi-channel support:** Telegram Bot and Webhook integration.
*   **Semantic Search:** Powered by OpenAI Embeddings and Pinecone.
*   **Cost Management:** Response caching and token/cost tracking.
*   **Human-in-the-loop:** Automated escalation for complex or off-topic queries.
*   **n8n Integration:** Workflow automation JSON included for advanced routing.

---

## Setup

### Prerequisites

*   Node.js (v18+)
*   OpenAI API Key
*   Pinecone Account and API Key
*   Telegram Bot Token (via BotFather)

### Installation

1.  Clone the repository and install dependencies:
    ```bash
    npm install
    ```

2.  Configure environment variables:
    Copy `.env.example` to `.env` and fill in your credentials:
    ```bash
    cp .env.example .env
    ```

### Environment Variables

| Variable | Description |
| :--- | :--- |
| `OPENAI_API_KEY` | Your OpenAI API key for embeddings and chat. |
| `API_KEY` | Shared secret required by `/webhook` and `/ingest` (sent as `x-api-key` header). Without it, those endpoints reject all requests. |
| `TELEGRAM_BOT_TOKEN` | Token for your Telegram Bot (used by n8n). |
| `PINECONE_API_KEY` | Your Pinecone API key. |
| `PINECONE_INDEX_NAME` | The name of your Pinecone index (e.g., `idiomas-assistant`). |
| `PINECONE_ENVIRONMENT` | Your Pinecone region (e.g., `us-east-1-gcp`). |
| `CORS_ORIGIN` | Optional. Comma-separated list of allowed browser origins. CORS is blocked by default. |

---

## Usage

### 1. Document Ingestion
Before starting the assistant, you must load the business documents into the vector database:
```bash
npm run vector:ingest
```
This script processes the files in `data/documents/`:
*   `horarios.md`: Class schedules and shifts.
*   `precios.md`: Tuition fees and discounts.
*   `informacion_general.md`: Levels, certifications, and enrollment processes.

### 2. Start the Server
Run the development server with nodemon:
```bash
npm run dev
```
The server will start on `http://localhost:3000`.

---

## n8n Integration

A pre-configured n8n workflow is available in the `n8n/` directory. This workflow handles:
*   Incoming Telegram messages.
*   Generic webhook requests.
*   Routing to the Node.js backend.
*   Conditional responses for human escalation via Slack/Email.

**To import:**
1. Open n8n.
2. Go to **Menu -> Import from File**.
3. Select `n8n/linguapro_n8n_flow.json`.

---

## Deployment to Render

This project includes a Dockerfile and Render configuration for easy deployment.

### Prerequisites
1. [Render account](https://render.com/)
2. [GitHub repository](https://github.com/) with your code
3. All required API keys (OpenAI, Pinecone, Telegram)

### Steps

1. **Push to GitHub:**
   ```bash
   git add .
   git commit -m "Add LinguaPro assistant"
   git push origin main
   ```

2. **Connect to Render:**
   - Go to [Render Dashboard](https://dashboard.render.com/)
   - Click "New +" → "Blueprint"
   - Connect your GitHub repository
   - Render will detect `render.yaml` and configure automatically

3. **Set Environment Variables in Render:**
   In the Render dashboard, navigate to your service → Environment:
   - `OPENAI_API_KEY`: Your OpenAI API key
   - `API_KEY`: Shared secret for `/webhook` and `/ingest` (generate a long random value)
   - `PINECONE_API_KEY`: Your Pinecone API key
   - `PINECONE_INDEX_NAME`: `idiomas-assistant`
   - `PINECONE_ENVIRONMENT`: `us-east-1-gcp` (or your region)
   - `BACKEND_URL`: Auto-generated by Render
   - `BASE_URL`: Same as BACKEND_URL

4. **First-Time Setup:**
   After deployment, ingest documents (requires the API key):
   ```bash
   curl -X POST https://your-backend.onrender.com/ingest -H "x-api-key: YOUR_API_KEY"
   ```
   Or use the n8n workflow schedule trigger.

5. **Configure n8n:**
   - Deploy n8n separately (n8n.cloud or self-hosted)
   - Import `n8n/linguapro_n8n_flow.json`
   - Set environment variables in n8n:
     - `BACKEND_URL`: Your Render backend URL
     - `TELEGRAM_BOT_TOKEN`: Your Telegram bot token
     - `ESCALATION_WEBHOOK_URL`: Slack/email for human notifications
   - In every HTTP Request node that calls the backend, add the header `x-api-key` with the same value as the backend's `API_KEY`

6. **Configure Telegram Webhook:**
   Set Telegram webhook to point to your **n8n instance**, not the backend:
   ```
   https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook?url=<YOUR_N8N_WEBHOOK_URL>
   ```

### Troubleshooting

- **Health check fails:** Verify `/health` endpoint returns 200
- **Backend returns 401:** Check that `API_KEY` is set on the backend and that the request includes the matching `x-api-key` header
- **Backend returns 429:** Rate limit reached (30 req/min on `/webhook`, 3 req/hour on `/ingest`) — wait and retry
- **Pinecone connection fails:** Check API key and index existence
- **Document ingestion fails:** Check file permissions in `data/documents/`
- **n8n cannot reach backend:** Verify CORS and firewall settings

---

## Example Queries

*   "¿Cuáles son los horarios de los sábados?"
*   "¿Cuánto cuesta la mensualidad de inglés B1?"
*   "¿Qué requisitos necesito para inscribirme?"
*   "¿Dan certificados internacionales?" (Likely to trigger RAG context)
*   "¿Quién ganó el mundial?" (Likely to trigger human escalation)

---

## Monitoring

The system tracks metrics through the `ragService`:
*   Total queries processed.
*   Total estimated API cost.
*   Escalation rate.
*   Cache hit rate.

Access these metrics via the health check or internal logging.

## Link for with the web form
`https://form.typeform.com/to/YylXkQYi`