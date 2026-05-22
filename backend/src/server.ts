import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';

// Config imports
import { prisma } from './config/db';
import { initializePresence } from './services/presenceService';

// Controller imports
import { register, login } from './controllers/authController';
import {
  getUserChats,
  createChat,
  getChatMessages,
  searchUsers,
  uploadMedia,
} from './controllers/chatController';

// Middleware imports
import { authenticateJWT, socketAuthMiddleware } from './middleware/auth';
import { upload } from './middleware/upload';

// Socket handlers
import { registerPresenceHandlers } from './sockets/presenceHandler';
import { registerChatHandlers } from './sockets/chatHandler';

// Load environment variables
dotenv.config();

const app = express();
const server = http.createServer(app);

// CORS configuration
const corsOptions = {
  origin: '*', // For development, allow all origins
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files statically
const uploadsStaticDir = process.env.VERCEL
  ? '/tmp/uploads'
  : path.resolve(__dirname, '../uploads');
app.use('/uploads', express.static(uploadsStaticDir));

// -------------------------------------------------------------
// HTTP REST ROUTES
// -------------------------------------------------------------

// Auth endpoints
app.post('/api/auth/register', register);
app.post('/api/auth/login', login);

// Chat & Social endpoints (Protected by JWT)
app.get('/api/chats', authenticateJWT as any, getUserChats as any);
app.post('/api/chats', authenticateJWT as any, createChat as any);
app.get('/api/chats/:roomId/messages', authenticateJWT as any, getChatMessages as any);
app.get('/api/users/search', authenticateJWT as any, searchUsers as any);

// Media Upload endpoint (Protected by JWT)
app.post(
  '/api/media/upload',
  authenticateJWT as any,
  upload.single('file'),
  uploadMedia as any
);

// Health Check Route
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'OK', timestamp: new Date() });
});

// Global Express Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('🔥 Global Exception intercepted:', err);
  res.status(err.status || 500).json({
    error: err.message || 'An unexpected internal server error occurred.',
  });
});

// -------------------------------------------------------------
// DUAL HYBRID SERVERLESS & LOCAL BOOTSTRAP GATEWAY
// -------------------------------------------------------------
let isDbConnected = false;

async function ensureConnected() {
  if (!isDbConnected) {
    await prisma.$connect();
    await initializePresence();
    isDbConnected = true;
  }
}

// Serverless Handler for Vercel deployment
export default async function handler(req: any, res: any) {
  // Ensure DB & presence services are active
  await ensureConnected();

  if (!res.socket.server.io) {
    console.log('⚡ Initializing Serverless Socket.io instance on Vercel...');
    
    const ioInstance = new Server(res.socket.server as any, {
      cors: corsOptions,
      path: '/socket.io/',
      addTrailingSlash: false,
      pingTimeout: 60000,
      pingInterval: 25000,
    });
    
    ioInstance.use(socketAuthMiddleware);
    
    ioInstance.on('connection', (socket) => {
      const user = socket.data.user;
      console.log(`🔌 Socket connected serverless: ${user.username} (Socket ID: ${socket.id})`);
      registerPresenceHandlers(ioInstance, socket);
      registerChatHandlers(ioInstance, socket);
      
      socket.on('error', (err) => {
        console.error(`Socket error for ${user.username}:`, err);
      });
    });
    
    res.socket.server.io = ioInstance;
  }
  
  // Forward request to standard Express router
  return app(req, res);
}

// Standalone Server Bootstrap for local development
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 5000;
  
  const bootstrapLocal = async () => {
    try {
      await prisma.$connect();
      console.log('📦 Database Engine: Prisma client connected successfully (Local).');
      await initializePresence();

      const ioLocal = new Server(server, {
        cors: corsOptions,
        pingTimeout: 60000,
        pingInterval: 25000,
      });

      ioLocal.use(socketAuthMiddleware);

      ioLocal.on('connection', (socket) => {
        const user = socket.data.user;
        console.log(`🔌 Socket connected locally: ${user.username} (Socket ID: ${socket.id})`);
        registerPresenceHandlers(ioLocal, socket);
        registerChatHandlers(ioLocal, socket);

        socket.on('error', (err) => {
          console.error(`Socket error for ${user.username}:`, err);
        });
      });

      server.listen(PORT, () => {
        console.log(`🚀 Chat server is active and listening locally on port ${PORT}`);
        console.log(`📡 WebSocket Gateway running in concurrent local namespace`);
      });
    } catch (error) {
      console.error('🚨 Local server startup failed:', error);
      process.exit(1);
    }
  };

  // Handle termination signals for clean shutdown
  process.on('SIGTERM', async () => {
    console.log('Shutting down server gracefully...');
    await prisma.$disconnect();
    server.close(() => {
      process.exit(0);
    });
  });

  bootstrapLocal();
}
