import amqp from 'amqplib';
import { NOTIFICATION_EXCHANGE } from '../config/rabbitmq.config.js';
import {
  sendRegistrationEmail,
  sendTransactionEmail,
  sendTransactionFailureEmail,
} from '../services/email.service.js';

const NOTIFICATION_QUEUE = 'notification.email';
const ROUTING_KEYS = {
  registration: 'notification.registration',
  transactionSuccess: 'notification.transaction.success',
  transactionFailure: 'notification.transaction.failure',
};

const handleNotification = async (routingKey, payload) => {
  const { email, name, amount, toAccountId } = payload;

  switch (routingKey) {
    case ROUTING_KEYS.registration:
      return sendRegistrationEmail(email, name);
    case ROUTING_KEYS.transactionSuccess:
      return sendTransactionEmail(email, name, amount, toAccountId);
    case ROUTING_KEYS.transactionFailure:
      return sendTransactionFailureEmail(email, name);
    default:
      throw new Error(`Unsupported notification routing key: ${routingKey}`);
  }
};

const startNotificationWorker = async () => {
  if (!process.env.RABBITMQ_URL) {
    throw new Error('RABBITMQ_URL is not configured');
  }

  const connection = await amqp.connect(process.env.RABBITMQ_URL);
  const channel = await connection.createChannel();

  await channel.assertExchange(NOTIFICATION_EXCHANGE, 'topic', { durable: true });
  await channel.assertQueue(NOTIFICATION_QUEUE, { durable: true });
  await channel.bindQueue(NOTIFICATION_QUEUE, NOTIFICATION_EXCHANGE, 'notification.#');

  channel.consume(NOTIFICATION_QUEUE, async (message) => {
    if (!message) {
      return;
    }

    try {
      const payload = JSON.parse(message.content.toString());
      const routingKey = message.fields.routingKey;

      await handleNotification(routingKey, payload);
      channel.ack(message);
    } catch (error) {
      console.error('Notification worker failed:', error);
      channel.nack(message, false, false);
    }
  });

  connection.on('close', () => {
    console.warn('Notification worker RabbitMQ connection closed');
  });

  console.log('Notification worker is waiting for notification events');
};

startNotificationWorker().catch((error) => {
  console.error('Failed to start notification worker:', error);
  process.exit(1);
});