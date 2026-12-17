import { describe, expect, it } from 'vitest';
import { mailProblem } from './customer';

describe('sign-up email problems', () => {
  it('turns email sending errors into a plain message', () => {
    expect(mailProblem('Error sending confirmation email')).toMatch(/could not send the email/);
    expect(mailProblem('Email address "x@y.com" not authorized')).toMatch(/could not send/);
    expect(mailProblem('email rate limit exceeded')).toMatch(/could not send/);
    expect(mailProblem('User already registered')).toBeNull();
  });
});
