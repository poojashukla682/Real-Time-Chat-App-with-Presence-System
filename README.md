# ConvoReal: Real-Time Chat Application with Redis Presence & Status Ticks

An ultra-sleek, premium real-time messaging application featuring 1-on-1 and group chats, throttled typing indicators, sent/delivered/read double-tick status tracking, media uploads, and dynamic user presence monitoring. Built with a **Node.js Express + Socket.io** backend and an **Expo React Native TypeScript** frontend.

---

## 🏗️ System Architecture & Folder Layout

The repository is divided into two decoupled modules to support separate cloud hosting (e.g., Railway for persistent TCP sockets and Vercel for the static Expo Web distribution):

```text
d:\time pass/
  ├── backend/                 # Node.js TypeScript REST & WebSocket Server
  │    ├── prisma/             # Relational Database Schema & Migrations (SQLite)
  │    ├── uploads/            # Server-side physical static folder for media uploads
  │    ├── src/
  │    │    ├── config/        # Prisma and Database Clients Initializers
  │    │    ├── controllers/   # REST Controllers (Auth & Chat Rooms)
  │    │    ├── middleware/    # JWT JWT auth gate and Multer limits
  │    │    ├── services/      # IPresenceManager Interface (Redis / Memory implementations)
  │    │    ├── sockets/       # Real-time event orchestrators (Presence & Messaging)
  │    │    └── server.ts      # Main Express App, HTTP & Socket.io server bootstrap
  │    ├── test-client.ts      # E2E programmatic integration socket test script
  │    └── tsconfig.json
  │
  └── frontend/                # React Native Expo TypeScript Frontend App
       ├── App.tsx             # Master Entry & Custom State-Driven Screen Navigator
       ├── src/
       │    ├── components/    # Reusable UI (BouncingDots, Pulse halos, Bubble cards)
       │    ├── context/       # Global State Providers (Auth Context & Socket.io Client Context)
       │    ├── screens/       # Views (Login, Chat Dashboard, Active Room, Group Creator)
       │    └── theme/         # Unified HSL-customized styling tokens for Dark Mode
       └── tsconfig.json
```

---

## 🔄 Real-Time Message Ticks & Presence Flow

```mermaid
sequenceDiagram
    autonumber
    actor Ravi as Ravi (Client A)
    participant Srv as WebSocket Gateway (Backend)
    participant DB as SQLite DB (Prisma)
    participant Redis as Redis Presence Store
    actor Priya as Priya (Client B)

    %% Connection
    Priya->>Srv: Connect (with JWT)
    Srv->>Redis: SADD user:sockets:Priya [socketId]
    Note over Redis: Active Socket count = 1
    Srv->>Redis: SET user:presence:Priya "online"
    Srv-->>Ravi: Broadcast 'user_presence_change' (Priya is Online 🟢)

    %% Message Sending
    Ravi->>Srv: send_message (content: "Hi Priya!")
    Srv->>Redis: SMembers user:sockets:Priya
    Note over Srv: Priya has active socket (Online)
    Srv->>DB: Save Message & Status: DELIVERED
    Srv-->>Priya: Emit 'new_message' (content: "Hi Priya!")
    Srv-->>Ravi: Emit 'new_message' (status: DELIVERED ✓✓)
    Note over Ravi: Ravi's screen shows Grey Double Ticks

    %% Message Reading
    Note over Priya: Priya opens Ravi's Chat Viewport
    Priya->>Srv: emit 'message_status' (status: READ)
    Srv->>DB: Update MessageStatus to READ
    Srv-->>Ravi: Emit 'status_update' (status: READ)
    Note over Ravi: Ravi's screen shows Blue Double Ticks ✓✓
```

---

## ⚡ Key Technical Features & Implementations

### 1. Dual Presence Adapter (Production-Grade Redis + Memory Fallback)
Presence tracking is engineered using a clean TypeScript interface `IPresenceManager`. 
*   **Redis Implementation**: Uses Redis sets (`SADD`, `SREM`, `SCARD`) to keep track of active socket IDs per user. This prevents conflicts when users are logged in from multiple devices simultaneously.
*   **Graceful Memory Fallback**: If Redis is not running locally (detected via custom connection timeout and error intercepts), the backend prints a warning and automatically activates an in-memory session mapping. **This allows developers to run and test the app immediately without installing Redis locally.**

### 2. Micro-Animations & Sleek Aesthetics
*   **Online Halo Pulse**: The green presence dot isn't static—it runs a continuous native animation loop changing scales and opacity values dynamically.
*   **Bouncing Typing Waves**: Three staggered bouncing circles animate gracefully whenever another participant typing status is received.
*   **Deep Dark Mode**: Utilizes custom color variables (`#0F172A` deep midnight background and Indigo Accent tones) for a polished, modern look.

### 3. Cross-Platform Media Attachment Fallback
On web views (e.g. deployed to Vercel), native Expo document libraries are bypassed in favor of a dynamically spawned standard DOM file upload element (`document.createElement('input')`). This ensures media attachments work flawlessly in mobile browsers and standard desktops alike.

---

## 🚀 Step-by-Step Local Launch Guide

### Step 1: Clone and Install
Open a terminal in the project root:
```bash
# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install
```

### Step 2: Database Setup & Migration
From the `backend/` directory:
```bash
# Provision database structure and generate prisma client
npm run prisma:migrate
```
This automatically compiles models and builds a local `chat.db` SQLite file under `backend/prisma/`.

### Step 3: Run the Services

1.  **Start Backend Server**:
    In the `backend/` folder:
    ```bash
    npm run dev
    ```
    You will see the console report:
    `🚀 Chat server is active and listening on port 5000`

2.  **Start Frontend Web View**:
    In the `frontend/` folder:
    ```bash
    npm run web
    ```
    This launches the Expo Web server. Press `w` to open it in your browser. Open **two separate browser windows** (e.g. standard and incognito) to simulate Ravi and Priya side-by-side!

---

## 🧪 Running Programmatic E2E Socket Verification

We have provided a automated CLI test script to verify all socket pipelines (Presence registers, Room mapping, Typing states, and Sent -> Delivered -> Read transitions) programmatically:

1.  Keep the backend dev server active (`npm run dev` in `backend/`).
2.  Open a second terminal inside `backend/` and run:
    ```bash
    npx tsx test-client.ts
    ```
3.  The console will run a mock messaging session and print real-time events, showing clean double-tick transition ticks in under 5 seconds!

---

## ☁️ Cloud Deployment Configuration Guidelines

### 1. Backend Deployed to Railway / Render (Persistent Sockets)
Standard Serverless functions on Vercel do **not** support persistent WebSockets. You must host the backend on a server platform like **Railway** or **Render**.

#### Railway Setup Steps:
1.  Connect your GitHub repository to Railway.
2.  Add a **Redis** service node to your project dashboard.
3.  Add the **Node.js Backend** service.
4.  Configure the environment variables in Railway:
    *   `PORT` = `5000`
    *   `JWT_SECRET` = `[Choose-A-Secure-String]`
    *   `REDIS_URL` = `[Bind to your Railway Redis connection string]`
5.  Railway will automatically detect the `backend/package.json`, compile the Prisma Client, run migrations, and spin up the server.

### 2. Frontend Deployed to Vercel (Expo Web SPA)
Vercel is the ultimate host for static web bundles like our Expo Web output.

#### Vercel Setup Steps:
1.  Add a new project in Vercel.
2.  Point to your GitHub repository and set the **Root Directory** as `frontend`.
3.  Set the Build Configuration:
    *   **Build Command**: `npx expo export:web` or `npm run build` (if custom script added)
    *   **Output Directory**: `dist`
4.  Deploy! Vercel will build the SPA, serve it statically, and provide a secure HTTPS web address.
