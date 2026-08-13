import { NOTIFICATION_EXCHANGE, getRabbitMQChannel } from '../config/rabbitmq.config.js';

const NOTIFICATION_ROUTING_KEYS = {
  registration: 'notification.registration',
  transactionSuccess: 'notification.transaction.success',
  transactionFailure: 'notification.transaction.failure',
};

const publishNotification = async (routingKey, payload) => {
  const channel = await getRabbitMQChannel();
  const message = Buffer.from(
    JSON.stringify({
      ...payload,
      emittedAt: new Date().toISOString(),
    })
  );

  const published = channel.publish(NOTIFICATION_EXCHANGE, routingKey, message, {
    contentType: 'application/json',
    persistent: true,
  });

  if (!published) {
    throw new Error(`Failed to publish notification event: ${routingKey}`);
  }

  return routingKey;
};

const sendRegistrationNotification = async (payload) => {
  return publishNotification(NOTIFICATION_ROUTING_KEYS.registration, payload);
};

const sendTransactionSuccessNotification = async (payload) => {
  return publishNotification(NOTIFICATION_ROUTING_KEYS.transactionSuccess, payload);
};

const sendTransactionFailureNotification = async (payload) => {
  return publishNotification(NOTIFICATION_ROUTING_KEYS.transactionFailure, payload);
};

export {
  NOTIFICATION_ROUTING_KEYS,
  publishNotification,
  sendRegistrationNotification,
  sendTransactionSuccessNotification,
  sendTransactionFailureNotification,
};