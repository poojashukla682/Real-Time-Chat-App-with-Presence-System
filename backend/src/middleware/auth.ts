import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { Socket } from 'socket.io';

export const JWT_SECRET = process.env.JWT_SECRET || 'chat-app-secret-key-12345';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    username: string;
  };
}

// HTTP Express Route Middleware
export function authenticateJWT(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: 'Authorization header is required.' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Token is missing from Authorization header.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string; username: string };
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Access token is invalid or has expired.' });
  }
}

// Socket.io Middleware
export function socketAuthMiddleware(
  socket: Socket,
  next: (err?: Error) => void
) {
  let token = socket.handshake.auth?.token || socket.handshake.headers?.authorization;

  if (!token) {
    return next(new Error('Authentication error: Token required.'));
  }

  // Handle "Bearer <token>" formatting
  if (typeof token === 'string' && token.startsWith('Bearer ')) {
    token = token.substring(7);
  }

  try {
    const decoded = jwt.verify(token as string, JWT_SECRET) as { id: string; username: string };
    socket.data.user = decoded;
    next();
  } catch (error) {
    return next(new Error('Authentication error: Invalid or expired token.'));
  }
}
