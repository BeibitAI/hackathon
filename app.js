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
const retryInvites = document.querySelector("#retry-invites");
const registrationContent = document.querySelector("#registration-content");
const result = document.querySelector("#result");

let nextMemberId = 1;
let submitting = false;

function showError(message) {
  formError.textContent = message;
  formError.hidden = !message;
}

function setRegistrationState(value, label, note = "", requiresCode = false) {
  state.dataset.state = value;
  stateText.textContent = label;
  availabilityNote.textContent = note;
  availabilityNote.hidden = !note;
  if (value === "unavailable") retryButton.hidden = false;
  const showCode = value === "open" && requiresCode;
  codeField.hidden = !showCode;
  codeInput.disabled = !showCode;
  codeInput.required = showCode;
  submitButton.disabled = value !== "open" || submitting;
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
      setRegistrationState("open", "Регистрация открыта", "", status.requiresCode === true);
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

function refreshMemberLabels() {
  Array.from(members.children).forEach((member, index) => {
    const number = index + 1;
    member.querySelector("label").textContent = `Участник ${number}`;
    member.querySelector("button").setAttribute("aria-label", `Удалить участника ${number}`);
  });
  addButton.disabled = members.children.length >= maxAccounts - 1;
}

addButton.addEventListener("click", () => {
  if (addButton.disabled) return;
  const row = memberTemplate.content.firstElementChild.cloneNode(true);
  const input = row.querySelector("input");
  input.id = `member-github-${nextMemberId++}`;
  row.querySelector("label").htmlFor = input.id;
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
  input.focus();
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

function validateName(input) {
  const length = input.value.trim().length;
  input.setCustomValidity(input.value && (length < 2 || length > 80) ? "Введите от 2 до 80 символов." : "");
}

form.addEventListener("input", ({ target }) => {
  showError("");
  if (target.classList.contains("github-login")) validateGitHubAccounts();
  if (target === form.elements.teamName || target === form.elements.captainName) validateName(target);
  if (target === codeInput) codeInput.setCustomValidity(codeInput.value.trim() ? "" : "Введите код регистрации.");
});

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
  if (submitting || state.dataset.state !== "open") return;
  showError("");
  const githubUsers = validateGitHubAccounts();
  validateName(form.elements.teamName);
  validateName(form.elements.captainName);
  if (!form.reportValidity()) return;

  const payload = {
    teamName: form.elements.teamName.value.trim(),
    captainName: form.elements.captainName.value.trim(),
    captainEmail: form.elements.captainEmail.value.trim(),
    githubUsers,
    website: form.elements.website.value,
  };
  if (!codeInput.disabled) payload.registrationCode = codeInput.value.trim();

  submitting = true;
  fields.disabled = true;
  submitButton.disabled = true;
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
    submitButton.disabled = false;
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
