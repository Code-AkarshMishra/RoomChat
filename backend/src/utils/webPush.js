const webpush = require('web-push');
const mongoose = require('mongoose');
const User = require('../models/User');

// In-memory fallback supports local/demo mode; MongoDB keeps subscriptions across restarts.
const pushSubscriptions = new Map();

const initWebPush = () => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:roomchat@example.com';
  if (!publicKey || !privateKey) {
    console.warn('[WebPush] VAPID keys not set; push notifications disabled.');
    return;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  console.log('[WebPush] VAPID configured; push notifications enabled.');
};

const saveSubscription = async (userId, subscription) => {
  const id = userId.toLowerCase();
  const subscriptions = pushSubscriptions.get(id) || [];
  const next = [...subscriptions.filter((item) => item.endpoint !== subscription.endpoint), subscription];
  pushSubscriptions.set(id, next);
  if (mongoose.connection.readyState === 1) {
    await User.findOneAndUpdate(
      { userId: id },
      { $pull: { pushSubscriptions: { endpoint: subscription.endpoint } } }
    );
    await User.findOneAndUpdate({ userId: id }, { $push: { pushSubscriptions: subscription } });
  }
};

const removeSubscription = async (userId, endpoint) => {
  const id = userId.toLowerCase();
  const remaining = (pushSubscriptions.get(id) || []).filter((item) => item.endpoint !== endpoint);
  if (remaining.length) pushSubscriptions.set(id, remaining);
  else pushSubscriptions.delete(id);
  if (mongoose.connection.readyState === 1) {
    await User.findOneAndUpdate({ userId: id }, { $pull: { pushSubscriptions: { endpoint } } });
  }
};

const sendPushNotification = async (toUserId, payload) => {
  const id = toUserId.toLowerCase();
  let subscriptions = pushSubscriptions.get(id) || [];
  if (mongoose.connection.readyState === 1) {
    try {
      const user = await User.findOne({ userId: id }).select('pushSubscriptions');
      if (user?.pushSubscriptions?.length) subscriptions = user.pushSubscriptions;
    } catch (err) {
      console.warn('[WebPush] Could not load subscriptions:', err.message);
    }
  }
  if (!subscriptions.length) return;

  const expiredEndpoints = [];
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload));
      console.log(`[WebPush] Sent push to ${toUserId}`);
    } catch (err) {
      console.warn(`[WebPush] Push failed for ${toUserId}:`, err.message);
      if (err.statusCode === 410 || err.statusCode === 404) expiredEndpoints.push(subscription.endpoint);
    }
  }));
  if (expiredEndpoints.length) {
    const remaining = subscriptions.filter((sub) => !expiredEndpoints.includes(sub.endpoint));
    pushSubscriptions.set(id, remaining);
    if (mongoose.connection.readyState === 1) {
      await User.findOneAndUpdate(
        { userId: id },
        { $pull: { pushSubscriptions: { endpoint: { $in: expiredEndpoints } } } }
      );
    }
  }
};

const getVapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || null;

module.exports = { initWebPush, saveSubscription, removeSubscription, sendPushNotification, getVapidPublicKey };
