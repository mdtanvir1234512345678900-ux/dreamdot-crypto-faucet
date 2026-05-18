import { defineConfig } from '@prisma/config';
import dotenv from 'dotenv';

// .env ফাইল লোড করার জন্য
dotenv.config();

export default defineConfig({
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
