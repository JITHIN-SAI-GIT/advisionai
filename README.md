# AdVision AI

AI-powered ad performance analyser. Upload a video or image ad, get CTR, engagement and conversion scores, hashtag suggestions, and actionable feedback — before you publish.

## Project Structure

This repository uses a microservices architecture, separated into three distinct folders:

```
advision ai/
├── frontend/             # Vite + React + TypeScript frontend (Port: 5173)
├── backend/              # Node.js + Express + TypeScript backend (Port: 4000)
└── ml-service/           # Python FastAPI Machine Learning service (Port: 8000)
```

## Prerequisites

- **Node.js** ≥ 18
- **Python** ≥ 3.11
- **MongoDB** running locally at `mongodb://localhost:27017` (or provide an Atlas URI)

## Setup

### 1. Install all dependencies

From the project root (`advision ai/`), run the helper script to install dependencies for all three services:

```bash
npm run install:all
```

*(This will run `npm install` in frontend and backend, and `pip install -r requirements.txt` in the ML service. Ensure you have a virtual environment active if you prefer.)*

### 2. Configure environment variables

**Backend (`backend/.env`)**:
```env
PORT=4000
MONGODB_URI=mongodb://localhost:27017/advision
JWT_SECRET=your_long_random_secret_here
ML_SERVICE_URL=http://localhost:8000
```

**Frontend (`frontend/.env`)**:
```env
VITE_API_URL=http://localhost:4000
```

### 3. Run all services

From the project root (`advision ai/`), you can start all three services simultaneously using `concurrently`:

```bash
npm run dev:all
```

This will launch:
1. React Frontend on `http://localhost:5173`
2. Express Backend on `http://localhost:4000`
3. FastAPI ML Service on `http://localhost:8000`

## Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | Vite, React 18, TypeScript, Tailwind CSS, framer-motion |
| Node Backend | Node.js, Express, TypeScript, MongoDB, Mongoose |
| ML Service | Python 3.11, FastAPI, LightGBM, SHAP, OpenCV |
| Auth | JWT (jsonwebtoken) + bcrypt |
