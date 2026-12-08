const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { upload } = require('../config/cloudinary');
const {
  getMessages,
  getCallHistory,
  viewOnceMedia,
  clearChatHistory,
  deleteMessage,
  editMessage,
  reactMessage,
  toggleStarMessage,
  togglePinnedMessage,
  uploadMedia,
  burnNoteAction,
  updateVibe,
  updateNotificationPreferences,
} = require('../controllers/chatController');
const { saveSubscription, removeSubscription, getVapidPublicKey } = require('../utils/webPush');

router.use(requireAuth);

router.get('/messages', getMessages);
router.get('/calls', getCallHistory);
router.post('/view-once', viewOnceMedia);
router.delete('/messages', clearChatHistory);
router.delete('/messages/:messageId', deleteMessage);
router.put('/messages/:messageId', editMessage);
router.post('/messages/:messageId/react', reactMessage);
router.post('/messages/:messageId/star', toggleStarMessage);
router.post('/messages/:messageId/pin', togglePinnedMessage);
router.post('/upload', upload.single('media'), uploadMedia);
router.post('/burn-note', burnNoteAction);
router.post('/vibe', updateVibe);
router.put('/notification-preferences', updateNotificationPreferences);

// Web Push: get VAPID public key
router.get('/push-key', (req, res) => {
  const key = getVapidPublicKey();
  if (!key) return res.status(503).json({ success: false, error: 'Push not configured' });
  res.json({ success: true, publicKey: key });
});

// Web Push: save/update subscription for logged-in user
router.post('/push-subscribe', async (req, res) => {
  const { subscription } = req.body;
  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ success: false, error: 'Invalid subscription' });
  }
  const userId = req.user?.userId;
  if (!userId) return res.status(401).json({ success: false, error: 'Unauthorized' });

  try {
    await saveSubscription(userId, subscription);
  } catch (error) {
    console.error('[WebPush] Could not save subscription:', error.message);
    return res.status(500).json({ success: false, error: 'Could not save push subscription' });
  }
  console.log(`[WebPush] Subscription saved for ${userId}`);
  res.json({ success: true, message: 'Subscribed to push notifications' });
});

// Web Push: unsubscribe
router.post('/push-unsubscribe', async (req, res) => {
  const userId = req.user?.userId;
  if (userId && req.body?.endpoint) await removeSubscription(userId, req.body.endpoint);
  res.json({ success: true });
});

module.exports = router;
