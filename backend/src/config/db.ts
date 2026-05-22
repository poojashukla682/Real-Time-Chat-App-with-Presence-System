import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';

let databaseUrl = process.env.DATABASE_URL;

if (process.env.VERCEL) {
  const tmpDbPath = '/tmp/chat.db';
  const bundledDbPath = path.resolve(process.cwd(), 'backend/prisma/chat.db');
  
  let sourceDb = bundledDbPath;
  if (!fs.existsSync(sourceDb)) {
    sourceDb = path.resolve(__dirname, '../../prisma/chat.db');
  }
  if (!fs.existsSync(sourceDb)) {
    sourceDb = path.resolve(__dirname, '../prisma/chat.db');
  }
  
  if (!fs.existsSync(tmpDbPath)) {
    try {
      if (fs.existsSync(sourceDb)) {
        fs.copyFileSync(sourceDb, tmpDbPath);
        console.log(`📋 Copied SQLite DB from ${sourceDb} to ${tmpDbPath}`);
      } else {
        console.log(`⚠️ SQLite template DB not found at ${sourceDb}, an empty file will be used.`);
      }
    } catch (err) {
      console.error('Failed to copy SQLite database to /tmp:', err);
    }
  }
  
  databaseUrl = `file:${tmpDbPath}`;
}

export const prisma = new PrismaClient(
  databaseUrl ? { datasources: { db: { url: databaseUrl } } } : undefined
);

