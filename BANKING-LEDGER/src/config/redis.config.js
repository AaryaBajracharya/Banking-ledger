import Redis from 'ioredis';

let redisClient;

const createRedisClient = () => {
  if (redisClient) return redisClient;

  const options = {
    lazyConnect: false,
  };

  redisClient = process.env.REDIS_URL
    ? new Redis(process.env.REDIS_URL, options)
    : new Redis(options);

  redisClient.on('error', (err) => console.error('Redis client error', err));
  redisClient.on('connect', () => console.log('Redis connecting'));
  redisClient.on('ready', () => console.log('Redis connected'));

  return redisClient;
}

const ensureConnected = async () => {
  return createRedisClient();
}

export {ensureConnected, createRedisClient}