import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * First coverage for the login page, chosen by blast radius rather than size.
 *
 * At 411 lines this is one of the smallest untested pages, and the one where a
 * regression is worst: a break here locks every user out, and a break in the
 * *other* direction lets someone in. So the assertions are about the two
 * transitions that matter and nothing else - when `login()` and `navigate()`
 * are called, and when they must not be.
 *
 * The negative assertions carry most of the weight. A page that renders an
 * error message *and also* signs the user in would pass a naive "shows an
 * error" test, so every failure path here asserts that neither `login` nor
 * `navigate` was reached.
 *
 * `getHomePathForRole` is deliberately NOT mocked: routing the wrong role to
 * the wrong home is one of the failures this file exists to catch, and mocking
 * it away would assert only that some string was passed to navigate.
 */

const mockLogin = jest.fn();
const mockNavigate = jest.fn();

jest.mock("../../services/api", () => ({
  api: { post: jest.fn(), get: jest.fn() },
  DEFAULT_SECURITY_SETTINGS: { loginVerificationEnabled: true, maxPasswordLength: 64 },
  fetchSecuritySettings: jest.fn(),
}));

jest.mock("react-router-dom", () => ({
  // eslint-disable-next-line jsx-a11y/anchor-has-content
  Link: ({ to, children, ...rest }) => <a href={String(to)} {...rest}>{children}</a>,
  useLocation: () => ({ pathname: "/login", search: "", state: null }),
  useNavigate: () => mockNavigate,
}));

// Not signed in, so the page renders the form instead of redirecting.
jest.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ user: null, role: null, login: mockLogin, isAuthReady: true }),
}));

// Fixed operands so the captcha has a knowable right answer: 2 + 3.
jest.mock("../../utils/captcha", () => ({ createCaptcha: () => ({ a: 2, b: 3 }) }));
jest.mock("../../utils/audit", () => ({ captureAuditContext: jest.fn() }));
jest.mock("../../utils/remembered_login", () => ({
  clearRememberedEmail: jest.fn(),
  readRememberedEmail: jest.fn(),
  saveRememberedEmail: jest.fn(),
}));
jest.mock("../../utils/login_background_preload", () => ({ loginBackgroundImage: "" }));

/**
 * Both modals are stubbed, and not only to keep the test focused: the sign-up
 * modal statically pulls in `sign_up.jsx` -> `BusinessAddressMapSelector` ->
 * `react-leaflet`, which ships ESM that CRA's jest config does not transform.
 * Rendering the login page in a test is impossible without cutting that chain.
 */
jest.mock("../../components/auth/SignUpModal", () => () => null);
jest.mock("./forgot_password", () => () => null);
jest.mock("../../context/ThemeContext", () => ({ useTheme: () => ({ theme: "light" }) }));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));

// eslint-disable-next-line import/first
import LoginPage from "./login";
// eslint-disable-next-line import/first
import { api, fetchSecuritySettings } from "../../services/api";
// eslint-disable-next-line import/first
import { captureAuditContext } from "../../utils/audit";
// eslint-disable-next-line import/first
import { saveRememberedEmail, clearRememberedEmail } from "../../utils/remembered_login";

// CRA sets resetMocks:true, so implementations go in beforeEach, not the factory.
beforeEach(() => {
  api.post.mockResolvedValue({ data: { success: false, message: "Incorrect email or password" } });
  fetchSecuritySettings.mockResolvedValue({
    data: { settings: { loginVerificationEnabled: true, maxPasswordLength: 64 } },
  });
  captureAuditContext.mockResolvedValue(null);
});

const renderLogin = async () => {
  const result = render(<LoginPage />);
  await waitFor(() => expect(screen.getByPlaceholderText(/enter your email/i)).toBeInTheDocument());
  return result;
};

/** Fill the form, answering the captcha correctly unless told otherwise. */
const fillForm = ({ email = "user@example.com", password = "secret", captchaAnswer = "5" } = {}) => {
  fireEvent.change(screen.getByPlaceholderText(/enter your email/i), { target: { value: email } });
  fireEvent.change(screen.getByPlaceholderText(/enter your password/i), { target: { value: password } });
  const captcha = screen.queryByLabelText(/verification: what is/i);
  if (captcha) fireEvent.change(captcha, { target: { value: captchaAnswer } });
};

const submit = () => fireEvent.click(screen.getByRole("button", { name: /login/i }));

describe("the login page", () => {
  it("renders the form", async () => {
    await renderLogin();
    expect(screen.getByPlaceholderText(/enter your email/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/enter your password/i)).toBeInTheDocument();
  });

  it("shows the captcha when login verification is on", async () => {
    await renderLogin();
    expect(screen.getByLabelText(/verification: what is 2 plus 3/i)).toBeInTheDocument();
  });
});

describe("the captcha gate", () => {
  it("does not send credentials when the answer is wrong", async () => {
    // The gate exists to stop automated attempts, so the request must not be
    // made at all - showing an error after sending it would defeat the point.
    await renderLogin();
    fillForm({ captchaAnswer: "9" });
    submit();

    await waitFor(() => expect(screen.getByText(/incorrect answer/i)).toBeInTheDocument());
    expect(api.post).not.toHaveBeenCalled();
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("sends them when the answer is right", async () => {
    await renderLogin();
    fillForm({ captchaAnswer: "5" });
    submit();

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith("login.php", expect.objectContaining({
      email: "user@example.com",
      password: "secret",
    }));
  });
});

describe("a rejected login", () => {
  it("signs nobody in and goes nowhere", async () => {
    // The assertion that matters. An error message alone would not catch a page
    // that also called login() - which is the failure that hands out access.
    await renderLogin();
    fillForm();
    submit();

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByText(/incorrect email or password/i)).toBeInTheDocument()
    );
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("clears the password field", async () => {
    // So a failed attempt cannot be resubmitted by pressing enter again, and so
    // the credential does not sit in the DOM after being refused.
    await renderLogin();
    fillForm();
    submit();

    await waitFor(() =>
      expect(screen.getByPlaceholderText(/enter your password/i)).toHaveValue("")
    );
  });

  it("signs nobody in when the request itself fails", async () => {
    // A network error is not an authorization decision; it must fail closed.
    api.post.mockRejectedValue(new Error("network"));
    await renderLogin();
    fillForm();
    submit();

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe("an accepted login", () => {
  // The success path waits 2s on a toast before redirecting, so these allow for it.
  const SUCCESS_TIMEOUT = 4000;

  it("signs the user in and sends them to their role's home", async () => {
    const user = { id: 9, username: "admin", role_id: 1, role: "Admin" };
    api.post.mockResolvedValue({ data: { success: true, user } });

    await renderLogin();
    fillForm();
    submit();

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith(user), { timeout: SUCCESS_TIMEOUT });
    expect(mockNavigate).toHaveBeenCalledWith("/admin", { replace: true });
  });

  it("sends a client to the client home, not the admin one", async () => {
    // getHomePathForRole is the real implementation here, so this is the test
    // that would catch a role being routed into someone else's workspace.
    const user = { id: 10, username: "cli", role_id: 4, role: "Client" };
    api.post.mockResolvedValue({ data: { success: true, user } });

    await renderLogin();
    fillForm();
    submit();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/client", { replace: true }), {
      timeout: SUCCESS_TIMEOUT,
    });
  });

  it("remembers the email only when the box is ticked", async () => {
    const user = { id: 11, username: "sec", role_id: 2, role: "Secretary" };
    api.post.mockResolvedValue({ data: { success: true, user } });

    await renderLogin();
    fillForm();
    fireEvent.click(screen.getByLabelText(/remember me/i));
    submit();

    await waitFor(() => expect(saveRememberedEmail).toHaveBeenCalledWith("user@example.com"), {
      timeout: SUCCESS_TIMEOUT,
    });
    expect(clearRememberedEmail).not.toHaveBeenCalled();
  });

  it("forgets it when the box is left unticked", async () => {
    // The inverse half of "only when ticked". Without it the assertion above
    // passes for a page that saves the email unconditionally, which would leave
    // one user's address on a shared machine.
    const user = { id: 12, username: "acc", role_id: 3, role: "Accountant" };
    api.post.mockResolvedValue({ data: { success: true, user } });

    await renderLogin();
    fillForm();
    submit();

    await waitFor(() => expect(clearRememberedEmail).toHaveBeenCalled(), {
      timeout: SUCCESS_TIMEOUT,
    });
    expect(saveRememberedEmail).not.toHaveBeenCalled();
  });
});
