const MAX_CHAT_LENGTH = 300;

const validateChatMessage = (body = {}) => {
  const errors = [];
  if (typeof body.text !== 'string') {
    return {
      isValid: false,
      errors: [{ field: 'text', message: 'Message text must be a string.' }],
      data: { text: '' },
    };
  }

  const text = body.text.trim();

  if (text.length === 0) {
    errors.push({ field: 'text', message: 'Message cannot be empty.' });
  } else if (text.length > MAX_CHAT_LENGTH) {
    errors.push({
      field: 'text',
      message: `Message must not exceed ${MAX_CHAT_LENGTH} characters.`,
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: { text },
  };
};

module.exports = {
  MAX_CHAT_LENGTH,
  validateChatMessage,
};
