import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * The wrong-code budget, from the side the user sees it.
 *
 * The limit itself is enforced in backend/api/password_reset_verify_code.php -
 * nothing here can be trusted to hold anyone back. What this file covers is the
 * part the backend cannot do: that the count is shown before it runs out, and
 * that once it has, the card stops offering a code it already knows the server
 * will refuse. A form that kept the Verify button live through the cooldown
 * would spend the user's patience on requests that cannot succeed.
 */

const mockLogin = jest.fn();
const mockErrorMessages = [];

jest.mock("../../services/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  apiSession: { post: jest.fn() },
  DEFAULT_SECURITY_SETTINGS: { maxPasswordLength: 64, passwordExpiryDays: 90 },
  fetchSecuritySettings: jest.fn(),
  normalizeSecuritySettings: (settings) => settings,
}));

jest.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ login: mockLogin }),
}));

// The real hook raises a toast; the message is captured instead so the failure
// wording can be asserted without rendering react-hot-toast.
jest.mock("../../utils/feedback", () => ({
  showSuccessToast: jest.fn(),
  useErrorToastState: () => {
    const { useState } = require("react");
    const [value, setValue] = useState("");
    return [
      value,
      (next) => {
        const message = typeof next === "function" ? next(value) : next;
        if (message) {
          mockErrorMessages.push(String(message));
        }
        setValue(message);
      },
    ];
  },
}));

// eslint-disable-next-line import/first
import ForgotPasswordModal from "./forgot_password";
// eslint-disable-next-line import/first
import { apiSession } from "../../services/api";

const SECURITY_SETTINGS = { maxPasswordLength: 64, passwordExpiryDays: 90 };

beforeEach(() => {
  mockErrorMessages.length = 0;
});

const renderModal = () =>
  render(
    <ForgotPasswordModal
      open
      onClose={jest.fn()}
      defaultEmail="user@example.com"
      securitySettingsOverride={SECURITY_SETTINGS}
    />
  );

/** Walks the card to the code step with a code that allows five attempts. */
const sendCode = async () => {
  apiSession.post.mockResolvedValueOnce({
    data: {
      success: true,
      message: "If the email is registered, a code has been sent.",
      code_expires_in_minutes: 5,
      code_max_attempts: 5,
    },
  });

  fireEvent.click(screen.getByRole("button", { name: /send code/i }));
  await waitFor(() => expect(screen.getByLabelText(/verification code/i)).toBeInTheDocument());
};

const enterCode = async (code = "123456") => {
  fireEvent.change(screen.getByLabelText(/verification code/i), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: /^verify$/i }));
};

const wrongCodeResponse = (attemptsRemaining) => ({
  response: {
    status: 400,
    data: {
      success: false,
      message: `Invalid or expired code. ${attemptsRemaining} attempts left before you have to request a new one.`,
      code_attempts_remaining: attemptsRemaining,
      code_max_attempts: 5,
    },
  },
});

const exhaustedResponse = {
  response: {
    status: 429,
    data: {
      success: false,
      message:
        'Too many incorrect verification codes (5 allowed). That code is no longer valid - you can request a new one in 15 minutes.',
      code_attempts_exhausted: true,
      code_attempts_remaining: 0,
      code_max_attempts: 5,
      retry_after_seconds: 900,
    },
  },
};

describe("the forgot password card", () => {
  it("says how many tries a code allows before any are spent", async () => {
    renderModal();
    await sendCode();

    expect(
      screen.getByText(/you can enter this code up to 5 times before you have to request a new one/i)
    ).toBeInTheDocument();
  });

  it("counts down the tries left as codes are rejected", async () => {
    renderModal();
    await sendCode();

    apiSession.post.mockRejectedValueOnce(wrongCodeResponse(4));
    await enterCode();

    await waitFor(() =>
      expect(
        screen.getByText(/4 attempts left of 5 before you have to request a new code/i)
      ).toBeInTheDocument()
    );
    // Still on the code step: there are tries left to spend.
    expect(screen.getByLabelText(/verification code/i)).toBeInTheDocument();
  });

  it("sends the user back for a new code once the tries are gone", async () => {
    renderModal();
    await sendCode();

    apiSession.post.mockRejectedValueOnce(exhaustedResponse);
    await enterCode();

    // The server has thrown the code away, so the code step would be a dead end.
    await waitFor(() => expect(screen.queryByLabelText(/verification code/i)).not.toBeInTheDocument());
    expect(mockErrorMessages.at(-1)).toMatch(/no longer valid/i);
  });

  it("keeps a code already in the inbox usable while resending is on hold", async () => {
    renderModal();
    await sendCode();

    // The send allowance ran out, not the guesses: the wait is on issuing codes.
    apiSession.post.mockRejectedValueOnce({
      response: {
        status: 429,
        data: {
          success: false,
          message: "Too many password reset requests. Please try again in 15 minutes.",
          retry_after_seconds: 900,
        },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /resend/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /15:00/ })).toBeDisabled());
    expect(screen.getByRole("button", { name: /^verify$/i })).toBeEnabled();
  });

  it("will not ask for a new code until the wait is over", async () => {
    renderModal();
    await sendCode();

    apiSession.post.mockRejectedValueOnce(exhaustedResponse);
    await enterCode();

    const retryButton = await screen.findByRole("button", { name: /try again in 15:00/i });
    expect(retryButton).toBeDisabled();

    const callsBefore = apiSession.post.mock.calls.length;
    fireEvent.click(retryButton);
    expect(apiSession.post).toHaveBeenCalledTimes(callsBefore);
  });
});
