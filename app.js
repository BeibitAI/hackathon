"use strict";

const maxAccounts = 3;
const apiBase = document.querySelector('meta[name="registration-api"]').content.trim().replace(/\/+$/, "");
const handlePattern = /^(?!.*--)[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;
const form = document.querySelector("#registration-form");
const fields = document.querySelector("#registration-fields");
const state = document.querySelector("#registration-state");
const stateText = document.querySelector("#state-text");
const availabilityNote = document.querySelector("#availability-note");
const retryButton = document.querySelector("#retry-button");
const submitButton = document.querySelector("#submit-button");
const addButton = document.querySelector("#add-member");
const members = document.querySelector("#members");
const memberTemplate = document.querySelector("#member-template");
const formError = document.querySelector("#form-error");
const codeField = document.querySelector("#registration-code-field");
const codeInput = document.querySelector("#registration-code");
const codeLabel = document.querySelector("#registration-code-label");
const codeHint = document.querySelector("#code-hint");
const emailInput = document.querySelector("#captain-email");
const emailVerification = document.querySelector("#email-verification");
const sendCodeButton = document.querySelector("#send-code");
const sendCodeStatus = document.querySelector("#send-code-status");
const retryInvites = document.querySelector("#retry-invites");
const registrationContent = document.querySelector("#registration-content");
const result = document.querySelector("#result");

let nextMemberId = 1;
let submitting = false;
let emailMode = false;
let sendingCode = false;
let codeEmail = emailInput.value.trim().toLowerCase();
let codeButtonTimer;
const resendDeadlines = new Map();

function showError(message) {
  formError.textContent = message;
  formError.hidden = !message;
}

function setRegistrationState(value, label, note = "", requiresCode = false, verification = "shared") {
  state.dataset.state = value;
  stateText.textContent = label;
  availabilityNote.textContent = note;
  availabilityNote.hidden = !note;
  if (value === "unavailable") retryButton.hidden = false;
  emailMode = value === "open" && verification === "email";
  const showCode = value === "open" && (requiresCode || emailMode);
  emailVerification.hidden = !emailMode;
  codeField.hidden = !showCode;
  codeInput.disabled = !showCode;
  codeInput.required = showCode;
  codeInput.autocomplete = emailMode ? "one-time-code" : "off";
  codeInput.inputMode = emailMode ? "numeric" : "text";
  codeInput.maxLength = emailMode ? 6 : 128;
  if (emailMode) codeInput.pattern = "[0-9]{6}";
  else codeInput.removeAttribute("pattern");
  codeLabel.textContent = emailMode ? "Код из письма" : "Код регистрации";
  codeHint.textContent = emailMode
    ? "Шесть цифр из письма BeibitAI (beibitai67@gmail.com)."
    : "Код выдают организаторы хакатона.";
  codeInput.setCustomValidity("");
  updateActionButtons();
}

async function checkRegistration() {
  const retryWasFocused = document.activeElement === retryButton;
  retryButton.disabled = true;
  setRegistrationState("checking", "Проверяем регистрацию");

  try {
    const response = await fetch(`${apiBase}/api/registration-status`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
    const status = await response.json();
    if (!response.ok || typeof status.open !== "boolean") throw new Error("Invalid registration status");

    if (status.open) {
      setRegistrationState("open", "Регистрация открыта", "", status.requiresCode === true, status.verification);
      if (retryWasFocused) form.elements.teamName.focus();
    } else {
      setRegistrationState("closed", "Регистрация закрыта", "Приём заявок сейчас закрыт.");
    }
    retryButton.hidden = true;
  } catch {
    setRegistrationState("unavailable", "Регистрация недоступна", "Не удалось проверить, открыт ли приём заявок.");
  } finally {
    retryButton.disabled = false;
  }
}

function showCodeStatus(message, error = false) {
  sendCodeStatus.textContent = message;
  sendCodeStatus.dataset.error = String(error);
}

function updateActionButtons() {
  clearTimeout(codeButtonTimer);
  const wait = Math.max(0, (resendDeadlines.get(codeEmail) ?? 0) - Date.now());
  sendCodeButton.disabled = !emailMode || submitting || sendingCode || wait > 0;
  submitButton.disabled = state.dataset.state !== "open" || submitting || sendingCode;

  if (sendingCode) sendCodeButton.textContent = "Отправляем код…";
  else if (wait > 0) sendCodeButton.textContent = `Повторить через ${Math.ceil(wait / 1000)} с`;
  else sendCodeButton.textContent = "Отправить код";

  if (emailMode && wait > 0) codeButtonTimer = setTimeout(updateActionButtons, Math.min(wait, 1000));
}

function syncCodeEmail() {
  const address = emailInput.value.trim().toLowerCase();
  if (address === codeEmail) return;
  codeEmail = address;
  if (emailMode) {
    codeInput.value = "";
    codeInput.setCustomValidity("");
  }
  showCodeStatus("");
  updateActionButtons();
}

sendCodeButton.addEventListener("click", async () => {
  syncCodeEmail();
  if (sendCodeButton.disabled || !emailInput.reportValidity()) return;
  const address = codeEmail;
  const payload = { captainEmail: emailInput.value.trim(), website: form.elements.website.value };
  sendingCode = true;
  showCodeStatus("");
  updateActionButtons();

  try {
    const response = await fetch(`${apiBase}/api/send-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45000),
    });
    const data = await response.json().catch(() => null);
    const sent = response.ok && data?.sent === true;
    const retryAfter = Number(data?.retryAfter);
    if (Number.isFinite(retryAfter) && retryAfter > 0) {
      resendDeadlines.set(address, Date.now() + retryAfter * 1000);
    } else if (sent || response.status === 429) {
      resendDeadlines.set(address, Date.now() + 60000);
    }
    if (address !== codeEmail) return;

    if (sent) {
      showCodeStatus("Код отправлен. Проверьте входящие и папку «Спам».");
    } else {
      const message = typeof data?.error === "string" ? data.error : "Не удалось отправить код. Попробуйте ещё раз.";
      showCodeStatus(message, true);
    }
  } catch {
    if (address === codeEmail) showCodeStatus("Не удалось связаться с сервером. Попробуйте ещё раз.", true);
  } finally {
    sendingCode = false;
    updateActionButtons();
  }
});

function refreshMemberLabels() {
  Array.from(members.children).forEach((member, index) => {
    const number = index + 1;
    member.querySelector(".member-title").textContent = `Участник ${number}`;
    member.querySelector("button").setAttribute("aria-label", `Удалить участника ${number}`);
  });
  addButton.disabled = members.children.length >= maxAccounts - 1;
}

addButton.addEventListener("click", () => {
  if (addButton.disabled) return;
  const row = memberTemplate.content.firstElementChild.cloneNode(true);
  const memberId = `member-${nextMemberId++}`;
  const title = row.querySelector(".member-title");
  title.id = `${memberId}-title`;
  row.setAttribute("aria-labelledby", title.id);
  for (const field of row.querySelectorAll(".field")) {
    const input = field.querySelector("input");
    const label = field.querySelector("label");
    input.id = `${memberId}-${input.dataset.memberField}`;
    label.id = `${input.id}-label`;
    label.htmlFor = input.id;
    input.setAttribute("aria-labelledby", `${title.id} ${label.id}`);
  }
  row.querySelector("button").addEventListener("click", () => {
    const nextInput = row.nextElementSibling?.querySelector("input");
    row.remove();
    refreshMemberLabels();
    showError("");
    validateGitHubAccounts();
    (nextInput ?? addButton).focus();
  });
  members.append(row);
  refreshMemberLabels();
  row.querySelector("input").focus();
});

function validateGitHubAccounts() {
  const seen = new Set();
  return Array.from(form.querySelectorAll(".github-login"), (input) => {
    const handle = input.value.trim().replace(/^@/, "");
    const normalized = handle.toLowerCase();
    let message = "";

    if (input.value && !handlePattern.test(handle)) {
      message = "Логин GitHub может содержать до 39 латинских букв, цифр и одиночных дефисов. Начните и закончите буквой или цифрой.";
    } else if (seen.has(normalized)) {
      message = "Этот аккаунт уже указан в команде.";
    }
    input.setCustomValidity(message);
    if (handle) seen.add(normalized);
    return handle;
  });
}

function validateTrimmedText(input) {
  const length = input.value.trim().length;
  const minLength = Math.max(1, input.minLength);
  let message = "";
  if (!length && input.value) message = "Заполните это поле.";
  else if (length && (length < minLength || length > input.maxLength)) {
    message = `Введите от ${minLength} до ${input.maxLength} символов.`;
  }
  input.setCustomValidity(message);
}

form.addEventListener("input", ({ target }) => {
  showError("");
  if (target.classList.contains("github-login")) validateGitHubAccounts();
  if (target.hasAttribute("data-trimmed-text")) validateTrimmedText(target);
  if (target === emailInput) syncCodeEmail();
  if (target === codeInput && !emailMode) codeInput.setCustomValidity(codeInput.value.trim() ? "" : "Введите код регистрации.");
});

emailInput.addEventListener("change", syncCodeEmail);

function showRepository(url) {
  if (typeof url !== "string") return false;
  const link = document.querySelector("#repository-link");

  try {
    const repository = new URL(url);
    if (repository.origin !== "https://github.com" || repository.username || repository.password) return false;
    link.href = repository.href;
    link.hidden = false;
    return true;
  } catch {
    return false;
  }
}

function showInviteList(id, label, handles) {
  const feedback = document.querySelector(id);
  if (!Array.isArray(handles) || handles.length === 0) {
    feedback.hidden = true;
    return false;
  }
  feedback.textContent = `${label} ${handles.map((handle) => `@${handle}`).join(", ")}.`;
  feedback.hidden = false;
  return true;
}

function showResult(data) {
  const hasRepository = showRepository(data.repositoryUrl);
  const hasInvites = showInviteList("#invited-members", "Доступ предоставлен или приглашение отправлено для", data.invited);
  const hasPending = showInviteList("#pending-members", "Приглашения пока не отправлены для", data.pending);
  const message = document.querySelector("#result-message");
  if (!hasRepository) {
    message.textContent = "Заявка принята. Ссылка на репозиторий пока недоступна.";
  } else if (hasPending && !hasInvites) {
    message.textContent = "Репозиторий создан. Попробуйте отправить приглашения ещё раз.";
  } else {
    message.textContent = "Заявка принята. Чтобы получить доступ, примите приглашения в GitHub.";
  }
  retryInvites.hidden = !hasPending;
  document.querySelector("#result-members").hidden = !hasInvites && !hasPending;
  registrationContent.hidden = true;
  result.closest("section").setAttribute("aria-labelledby", "result-heading");
  result.hidden = false;
  document.querySelector("#result-heading").focus();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitting || sendingCode || state.dataset.state !== "open") return;
  syncCodeEmail();
  showError("");
  const githubUsers = validateGitHubAccounts();
  form.querySelectorAll("[data-trimmed-text]").forEach(validateTrimmedText);
  if (!form.reportValidity()) return;

  const payload = {
    teamName: form.elements.teamName.value.trim(),
    captainName: form.elements.captainName.value.trim(),
    captainGroup: form.elements.captainGroup.value.trim(),
    captainTelegram: form.elements.captainTelegram.value.trim(),
    captainEmail: form.elements.captainEmail.value.trim(),
    githubUsers,
    members: Array.from(members.children, (member) => ({
      fullName: member.querySelector('[data-member-field="full-name"]').value.trim(),
      group: member.querySelector('[data-member-field="group"]').value.trim(),
    })),
    website: form.elements.website.value,
  };
  if (!codeInput.disabled) payload.registrationCode = codeInput.value.trim();

  submitting = true;
  fields.disabled = true;
  updateActionButtons();
  submitButton.textContent = "Отправляем заявку…";
  form.setAttribute("aria-busy", "true");

  try {
    const response = await fetch(`${apiBase}/api/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || typeof data !== "object") {
      const message = typeof data?.error === "string" ? data.error : "Не удалось отправить заявку. Попробуйте ещё раз.";
      showError(message);
      return;
    }
    showResult(data);
  } catch {
    showError("Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.");
  } finally {
    submitting = false;
    fields.disabled = false;
    updateActionButtons();
    submitButton.textContent = "Зарегистрировать команду";
    form.removeAttribute("aria-busy");
  }
});

retryInvites.addEventListener("click", () => {
  result.hidden = true;
  registrationContent.hidden = false;
  result.closest("section").setAttribute("aria-labelledby", "registration-heading");
  document.querySelector("#registration-heading").focus();
  form.requestSubmit();
});

retryButton.addEventListener("click", checkRegistration);
void checkRegistration();
