const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const validateSignupInput = (body = {}) => {
  const errors = [];
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 60) {
    errors.push({ field: 'name', message: 'Name must be between 2 and 60 characters.' });
  }

  if (!email || !EMAIL_REGEX.test(email) || email.length > 120) {
    errors.push({ field: 'email', message: 'Please provide a valid email address.' });
  }

  if (password.length < 8) {
    errors.push({ field: 'password', message: 'Password must be at least 8 characters long.' });
  } else if (password.length > 128) {
    errors.push({ field: 'password', message: 'Password must not exceed 128 characters.' });
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.push({
      field: 'password',
      message: 'Password must contain at least one letter and one number.',
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: { name, email, password },
  };
};

const validateLoginInput = (body = {}) => {
  const errors = [];
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !EMAIL_REGEX.test(email)) {
    errors.push({ field: 'email', message: 'Please provide a valid email address.' });
  }

  if (!password) {
    errors.push({ field: 'password', message: 'Password is required.' });
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: { email, password },
  };
};

module.exports = {
  EMAIL_REGEX,
  validateSignupInput,
  validateLoginInput,
};
