import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import authRoutes from './routes/authRoutes';
import internalRoutes from './routes/internalRoutes';

const PORT = process.env.PORT ?? '3001';

const app = express();

// Middleware порядок: helmet → cors → cookie-parser → json → routes
app.use(helmet());
app.use(cors());
app.use(cookieParser());
app.use(express.json());

// Публичные маршруты
app.use('/api/v1/auth', authRoutes);

// Внутренние маршруты (только для game-server через Docker-сеть)
app.use('/internal', internalRoutes);

const listenPort = process.env.NODE_ENV === 'test' ? 0 : Number(PORT);
export const server = app.listen(listenPort, () => {
  console.log(`auth service listening on port ${listenPort}`);
});

function shutdown(): void {
  server.close(() => {
    console.log('auth service stopped');
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export default app;
