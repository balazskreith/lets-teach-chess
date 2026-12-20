# Train Chess Online

## Requirements

- Node.js >= 22
- Docker (for MongoDB)

## Running locally

1. Start MongoDB:
   ```bash
   docker compose up -d
   ```
   If your user is not in the `docker` group, prefix Docker commands with `sudo`,
   or add yourself to the group (`sudo usermod -aG docker $USER`, then log out and back in).

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the dev server:
   ```bash
   npm run dev
   ```
   The app is available at http://localhost:3000.

On first start the app creates the `chessmongo` database with the `puzzles` and
`famousgames` collections. MongoDB must be running before the dev server starts,
because the connection is set up at startup (`instrumentation.ts`).

To stop MongoDB:
```bash
docker compose down
```

## Production build

```bash
npm run build
npm start
```

Or with Docker:
```bash
docker build -t lets-teach-chess .
docker run -p 3000:3000 lets-teach-chess
```

## Configuration

- **MongoDB**: the connection is currently hardcoded in `src/services/mongodb.ts`
  (`mongodb://admin:admin123@localhost:27017/`, database `chessmongo`), matching
  `docker-compose.yml`. The `MONGODB_URI` / `MONGODB_DB` variables are not read yet.
  Because of `localhost`, the app running inside its Docker image cannot reach MongoDB
  in another container.
- **`NEXT_PUBLIC_CONTROLLER_URL`**: controller server address, defaults to
  `http://192.168.50.156:8080` (`src/config/index.ts`).
