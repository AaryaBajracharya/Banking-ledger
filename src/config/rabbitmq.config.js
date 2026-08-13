import amqp from 'amqplib';

const NOTIFICATION_EXCHANGE = 'notifications';

let connection;
let channel;

const getRabbitMQConnection = async () => {
  if (connection) {
    return connection;
  }

  if (!process.env.RABBITMQ_URL) {
    throw new Error('RABBITMQ_URL is not configured');
  }

  connection = await amqp.connect(process.env.RABBITMQ_URL);

  connection.on('error', (error) => {
    console.error('RabbitMQ connection error:', error);
  });

  connection.on('close', () => {
    connection = undefined;
    channel = undefined;
    console.warn('RabbitMQ connection closed');
  });

  return connection;
};

const getRabbitMQChannel = async () => {
  if (channel) {
    return channel;
  }

  const rabbitConnection = await getRabbitMQConnection();
  channel = await rabbitConnection.createChannel();

  await channel.assertExchange(NOTIFICATION_EXCHANGE, 'topic', { durable: true });

  return channel;
};

export { NOTIFICATION_EXCHANGE, getRabbitMQChannel };