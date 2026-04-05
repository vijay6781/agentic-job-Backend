#!/usr/bin/env node
/**
 * Waits for PostgreSQL to accept connections, then runs migrations.
 * Usage: node scripts/wait-and-migrate.js
 */
require('dotenv').config();
const { Pool } = require('pg');
const { execSync } = require('child_process');

const MAX_RETRIES = 20;
const RETRY_DELAY_MS = 2000;

async function waitForDB() {
  const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'job_portal',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    connectionTimeoutMillis: 3000,
  });

  for (let i = 1; i <= MAX_RETRIES; i++) {
    try {
      await pool.query('SELECT 1');
      await pool.end();
      console.log('✅ Database is ready!');
      return true;
    } catch (err) {
      console.log(`⏳ Waiting for DB... attempt ${i}/${MAX_RETRIES} (${err.message})`);
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }

  console.error('❌ Database did not become ready in time. Exiting.');
  process.exit(1);
}

async function main() {
  await waitForDB();
  console.log('🚀 Running migrations...');
  execSync('node scripts/migrate.js', { stdio: 'inherit' });
}

main();
