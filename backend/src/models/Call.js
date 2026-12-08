const mongoose = require('mongoose');

const callSchema = new mongoose.Schema(
  {
    caller: { type: String, required: true, index: true },
    receiver: { type: String, required: true, index: true },
    callType: { type: String, enum: ['audio', 'video'], default: 'video' },
    status: {
      type: String,
      enum: ['ringing', 'ongoing', 'completed', 'missed', 'declined', 'cancelled'],
      default: 'ringing',
      index: true,
    },
    startedAt: { type: Date, default: Date.now, index: true },
    answeredAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    durationSeconds: { type: Number, default: 0 },
  },
  { timestamps: true }
);

callSchema.index({ caller: 1, receiver: 1, startedAt: -1 });

module.exports = mongoose.model('Call', callSchema);
