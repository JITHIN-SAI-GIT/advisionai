# AdVision AI — Production Environment Variables Guide

This document lists all environment variables required to deploy and run **AdVision AI** in production across **Vercel** (Frontend) and **Render** (Backend + ML Service).

> [!IMPORTANT]
> **Security Notice**: Never commit actual API keys, database credentials, or JWT secrets to Git. Always configure these directly in your hosting provider's dashboard (Vercel Project Settings and Render Environment Settings).

---

## Architecture & Hosting Layout

```
                        ┌──────────────────────────────────────────────┐
                        │              Vercel (Frontend)               │
                        │            React 18 + Vite SPA               │
                        └──────────────────────┬───────────────────────┘
                                               │ (VITE_API_URL)
                                               ▼
                        ┌──────────────────────────────────────────────┐
                        │          Render (Express Backend)            │
                        │        Node.js + Express + TypeScript        │
                        └──────────────┬────────────────┬──────────────┘
       (MONGODB_URI)                   │                │ (ML_SERVICE_URL)
             ▼                         │                ▼
┌─────────────────────────┐            │   ┌───────────────────────────┐
│      MongoDB Atlas      │◄───────────┘   │   Render (ML Service)     │
│   Cloud Database (M0)   │                │ Python + FastAPI + OpenCV │
└─────────────────────────┘                └────────────┬──────────────┘
                                                        │ (GEMINI_API_KEY)
                                                        ▼
                                           ┌───────────────────────────┐
                                           │     Google Gemini API     │
                                           └───────────────────────────┘
```

---

## Master Environment Variable Matrix

| Variable Name | Target Service | Hosting Platform | Mandatory? | Secret? | Default / Fallback in Code | Functionality Dependent On It |
|---|---|---|---|---|---|---|
| `VITE_API_URL` | Frontend | **Vercel** | **Yes** | No | `http://localhost:4000` | Points the React UI to the deployed backend API endpoints |
| `MONGODB_URI` | Backend | **Render** | **Yes** | **Yes** | `mongodb://localhost:27017/advision` | Database storage for users, authentication, and ad evaluation history |
| `JWT_SECRET` | Backend | **Render** | **Yes** | **Yes** | `dev_secret_change_me` | Cryptographic signing and verification of user session JWT tokens |
| `ML_SERVICE_URL` | Backend | **Render** | **Yes** | No | `http://localhost:8000` | Proxying ad files from Express to the FastAPI ML prediction service |
| `GEMINI_API_KEY` | Backend | **Render** | **Yes** | **Yes** | None (throws error) | AI creative revision prompts, performance suggestions, and chat widget |
| `PORT` | Backend | **Render** | Auto (by Render) | No | `4000` | HTTP listener port on Render (automatically assigned via `$PORT`) |
| `LLM_API_KEY` | Backend | **Render** | Optional | **Yes** | None | Optional Anthropic fallback key (logs warning if missing) |
| `GEMINI_API_KEY` | ML Service | **Render** | **Yes** | **Yes** | None (falls back to OpenCV heuristics) | Gemini Multimodal Vision for creative content analysis & dynamic hashtags |
| `PORT` | ML Service | **Render** | Auto (by Render) | No | `8000` | Uvicorn server listener port on Render (bound via `$PORT`) |

---

## 1. Vercel — Frontend Environment Variables

Configure these in the **Vercel Dashboard** under **Project Settings > Environment Variables**:

### `VITE_API_URL`
- **Requirement**: **Mandatory**
- **Type**: Public URL (Bundled into client build)
- **Secret**: No
- **What it does**: Controls where all frontend API requests (`/api/auth/*`, `/api/analyze/*`, `/api/chat`, PDF downloads) are sent.
- **Value to enter**: The full HTTPS URL of your deployed Express backend on Render.
- **Example value**: `https://advision-backend.onrender.com`
- **Where to obtain**: From your Render Web Service dashboard after deploying the backend.

---

## 2. Render — Backend Web Service Environment Variables

Configure these in the **Render Dashboard** under **Backend Service > Environment**:

### `MONGODB_URI`
- **Requirement**: **Mandatory**
- **Type**: Connection URI
- **Secret**: **Yes**
- **What it does**: Connects Mongoose to your MongoDB Atlas cluster.
- **Value to enter**: Your MongoDB Atlas cluster connection string.
- **Example format**: `mongodb+srv://<username>:<password>@<cluster-name>.mongodb.net/<database_name>?retryWrites=true&w=majority`
- **Where to obtain**: MongoDB Atlas Dashboard > Database > Connect > Drivers > Node.js.

### `JWT_SECRET`
- **Requirement**: **Mandatory**
- **Type**: Cryptographic Secret String
- **Secret**: **Yes**
- **What it does**: Signs authentication tokens issued during user login and signup, and validates them on protected routes.
- **Value to enter**: A cryptographically random string (at least 32 characters).
- **Example format**: `your_long_random_64_character_hex_secret_here`
- **Where to obtain**: Generate locally in terminal using:
  ```bash
  openssl rand -hex 32
  ```

### `ML_SERVICE_URL`
- **Requirement**: **Mandatory**
- **Type**: Service URL
- **Secret**: No
- **What it does**: Tells Express where to POST uploaded ad files for ML inference (`/predict`).
- **Value to enter**: The full HTTPS URL of your deployed Python FastAPI service on Render.
- **Example format**: `https://advision-ml.onrender.com`
- **Where to obtain**: From your Render ML Web Service dashboard after deploying the ML service.

### `GEMINI_API_KEY`
- **Requirement**: **Mandatory**
- **Type**: API Key
- **Secret**: **Yes**
- **What it does**: Powers `/api/analyze/:id/suggest` (actionable creative revision suggestions) and `/api/chat` (marketing assistant chatbot).
- **Value to enter**: Your Google AI Studio API key.
- **Where to obtain**: [Google AI Studio](https://aistudio.google.com/app/apikey).

### `PORT`
- **Requirement**: **Render Managed**
- **Type**: Integer
- **Secret**: No
- **What it does**: Specifies which port Express listens on. Render automatically supplies this variable.
- **Value**: Render sets `PORT=10000` by default.

### `LLM_API_KEY`
- **Requirement**: Optional
- **Type**: API Key
- **Secret**: **Yes**
- **What it does**: Legacy fallback API key for Anthropic Claude SDK (if configured).

---

## 3. Render — ML Service Environment Variables

Configure these in the **Render Dashboard** under **ML Service > Environment**:

### `GEMINI_API_KEY`
- **Requirement**: **Mandatory** (for full AI vision & hashtag capabilities)
- **Type**: API Key
- **Secret**: **Yes**
- **What it does**: Analyzes ad images and extracted video keyframes with Gemini Vision to extract creative categories, target audience, visual elements, and generate contextual hashtags.
- **Value to enter**: Your Google AI Studio API key (can be the same key used for the backend).
- **Where to obtain**: [Google AI Studio](https://aistudio.google.com/app/apikey).

### `PORT`
- **Requirement**: **Render Managed**
- **Type**: Integer
- **Secret**: No
- **What it does**: Port where Uvicorn serves FastAPI.
- **Render Start Command**:
  ```bash
  uvicorn app.main:app --host 0.0.0.0 --port $PORT
  ```

---

## Deployment Sequence & Dependency Order

To ensure all URLs are available when needed, deploy services in the following order:

```
Step 1: MongoDB Atlas (Create Cluster & Database User)
   │
   ▼
Step 2: Render ML Service (Deploy Python FastAPI)
   │    └── Produces: ML_SERVICE_URL
   ▼
Step 3: Render Backend Service (Deploy Node.js Express)
   │    └── Uses: MONGODB_URI, ML_SERVICE_URL, GEMINI_API_KEY, JWT_SECRET
   │    └── Produces: Backend URL
   ▼
Step 4: Vercel Frontend (Deploy React Vite SPA)
        └── Uses: VITE_API_URL (Backend URL from Step 3)
```

---

## Critical Security Checklist

- [x] All `.env` files are excluded from Git via `.gitignore`.
- [x] No secrets or credentials are hardcoded into tracked files.
- [x] Example files (`.env.example`) contain only placeholders and documentation.
- [x] Passwords and API keys are sanitized in server logs.
- [x] Frontend only exposes `VITE_API_URL` (no backend credentials or database URIs bundled into client JavaScript).
- [ ] Whitelist `0.0.0.0/0` in MongoDB Atlas Network Access so Render server instances can connect.

