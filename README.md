# 🎯 Job Portal Backend

AI-powered job matching backend — scrapes real company career portals, matches jobs to user profiles using Claude AI, and sends email notifications via AWS SES.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        API Server (Express)                  │
│  /api/auth   /api/profile   /api/jobs   /api/admin          │
└──────────────────────────┬──────────────────────────────────┘
                           │
              ┌────────────▼────────────┐
              │   BullMQ Job Queues      │
              │  (backed by Redis)       │
              └──┬──────────┬───────────┘
                 │          │
    ┌────────────▼──┐   ┌───▼──────────────┐
    │ Scraper Worker │   │ Matching Worker   │
    │ (Greenhouse,   │   │ (Claude AI)       │
    │  Lever, etc.)  │   └───────────────────┘
    └────────────────┘
                           │
              ┌────────────▼────────────┐
              │  Notification Worker     │
              │  (AWS SES Email)         │
              └──────────────────────────┘
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 |
| Framework | Express.js |
| Database | PostgreSQL (AWS RDS) |
| Cache / Queue | Redis (AWS ElastiCache) + BullMQ |
| AI Matching | OpenAI GPT API |
| Email | AWS SES |
| Scraping | Axios + Cheerio + Playwright |
| Auth | JWT (bcrypt) |
| Deployment | Docker + AWS ECS Fargate |

---

## Quick Start (Local)

### 1. Clone & Install
```bash
git clone <your-repo>
cd job-portal-backend
npm install
cp .env.example .env   # fill in your values
```

### 2. Start with Docker Compose
```bash
docker-compose up -d
```
This spins up: API server + Worker + PostgreSQL + Redis

### 3. Run Migrations
```bash
node scripts/migrate.js
```

### 4. Trigger first scrape (via admin API)
```bash
curl -X POST http://localhost:3000/api/admin/scrape \
  -H "x-admin-key: YOUR_ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"source": "all"}'
```

---

## Environment Variables

See `.env.example` for full list. Key variables:

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `REDIS_HOST` | Redis host |
| `OPENAI_API_KEY` | OpenAI API key |
| `AWS_REGION` | AWS region (e.g. `ap-south-1`) |
| `SES_FROM_EMAIL` | Verified SES sender email |
| `JOB_MATCH_SCORE_THRESHOLD` | Min score to show/notify (default: 65) |
| `ADMIN_SECRET_KEY` | Admin API key |

---

## API Reference

### Auth
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login |
| GET  | `/api/auth/me` | Get current user |

### Profile
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/profile` | Get user profile |
| PUT | `/api/profile` | Update skills, preferences |

**Example profile update:**
```json
{
  "skills": ["Node.js", "AWS", "PostgreSQL", "Docker"],
  "experience_years": 3.8,
  "current_role": "Backend Engineer",
  "preferred_roles": ["Senior Backend Engineer", "Full Stack Engineer"],
  "preferred_locations": ["Delhi", "Remote", "Bangalore"],
  "employment_type": ["full-time", "remote"],
  "notify_email": true,
  "notify_frequency": "daily"
}
```

### Jobs
| Method | Endpoint | Description |
|---|---|---|
| GET  | `/api/jobs` | Get AI-matched jobs for user |
| GET  | `/api/jobs/search?q=node&location=remote` | Search all jobs |
| GET  | `/api/jobs/:jobId` | Get single job |
| GET  | `/api/jobs/saved/list` | Get saved jobs |
| POST | `/api/jobs/:jobId/save` | Toggle save job |
| POST | `/api/jobs/:jobId/apply` | Mark as applied |

**Query params for `/api/jobs`:**
- `min_score` — minimum match score (default: 50)
- `page`, `limit` — pagination

### Admin (requires `x-admin-key` header)
| Method | Endpoint | Description |
|---|---|---|
| GET  | `/api/admin/stats` | DB stats |
| GET  | `/api/admin/queue-stats` | BullMQ queue stats |
| POST | `/api/admin/scrape` | Trigger scrape `{ source: "all" \| "greenhouse" \| "lever" }` |
| POST | `/api/admin/match` | Trigger AI matching `{ userId? }` |
| POST | `/api/admin/notify` | Send pending email notifications |

---

## Job Scraping Sources

### Free Public APIs (no auth needed)
| ATS | Companies |
|---|---|
| **Greenhouse** | Anthropic, Notion, Figma, Stripe, Airbnb, Coinbase, Dropbox, Twilio |
| **Lever** | Netflix, Spotify, Reddit, Uber, Lyft, Atlassian |

Add more companies in `src/services/scraper/greenhouseScraper.js` and `leverScraper.js`.

---

## AWS Deployment

### ECS Fargate (Recommended)
1. Push Docker image to ECR
2. Create two ECS task definitions:
   - **API**: `CMD node src/app.js` — expose port 3000
   - **Worker**: `CMD node src/queues/worker.js` — no port needed
3. Use RDS PostgreSQL and ElastiCache Redis
4. Set env vars via ECS Task Definition or AWS Secrets Manager
5. Put API behind ALB with HTTPS

### EventBridge (Optional)
Replace node-cron with EventBridge rules to trigger Lambda → SQS → Worker for better serverless scaling.

---

## Project Structure

```
src/
├── app.js                          # Express entry point
├── config/
│   ├── db.js                       # PostgreSQL pool
│   └── redis.js                    # Redis + BullMQ connection
├── controllers/
│   ├── authController.js
│   ├── profileController.js
│   └── jobController.js
├── middleware/
│   ├── auth.js                     # JWT middleware
│   └── errorHandler.js             # Global error handler + asyncHandler
├── routes/
│   ├── auth.js
│   ├── profile.js
│   ├── jobs.js
│   └── admin.js
├── services/
│   ├── matching/
│   │   └── matchingService.js      # Claude AI matching engine
│   ├── scraper/
│   │   ├── greenhouseScraper.js    # Greenhouse ATS API
│   │   └── leverScraper.js         # Lever ATS API
│   ├── notification/
│   │   └── emailService.js         # AWS SES email
│   └── scheduler.js                # node-cron jobs
├── queues/
│   ├── matchingQueue.js            # BullMQ queue definitions
│   └── worker.js                   # BullMQ workers (run separately)
└── utils/
    └── logger.js                   # Winston logger

scripts/
└── migrate.js                      # DB schema migrations
```
# agentic-job-Backend
# agentic-job-Backend
