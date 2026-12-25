const mongoose = require('mongoose');

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    username: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 300,
    },
    moderationStatus: {
      type: String,
      enum: ['approved'],
      default: 'approved',
    },
    moderationSource: {
      type: String,
      enum: ['gemini'],
      default: 'gemini',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

chatMessageSchema.index({ matchId: 1, createdAt: -1, _id: -1 });

const ChatMessage =
  mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);

module.exports = ChatMessage;
