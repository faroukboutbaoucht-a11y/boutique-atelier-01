import { answerQuestion } from './assistant-model.mjs?v=9';

const suggestions = ['Des accessoires à moins de 150 DH', 'Comment choisir ma taille ?', 'Quels sont les délais de livraison ?'];

function element(name, text, className) {
  const node = document.createElement(name);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function mount(target, getCatalogue, productLink) {
  const title = element('h2', 'Pose ta question', 'assistant-title');
  const transcript = element('div', '', 'assistant-transcript');
  transcript.setAttribute('role', 'log');
  transcript.setAttribute('aria-label', 'Conversation avec l’assistant');
  transcript.setAttribute('aria-live', 'polite');
  const quick = element('div', '', 'assistant-suggestions');
  const form = element('form', '', 'assistant-form');
  const label = element('label', '', 'assistant-input');
  const input = element('input');
  input.type = 'text';
  input.placeholder = 'Ex. Quel est le prix du Cargo Nuit ?';
  input.required = true;
  input.maxLength = 200;
  input.autocomplete = 'off';
  const caption = element('span', 'Ta question', 'sr-only');
  label.append(caption, input);
  const submit = element('button', 'Envoyer', 'button primary');
  const clear = element('button', 'Effacer la conversation', 'text-button');
  clear.type = 'button';
  const privacy = element('p', 'Les questions sont traitées dans ton navigateur. Évite de saisir des coordonnées personnelles.', 'assistant-privacy');
  let recentProduct = '';
  let busy = false;

  function message(speaker, text, links = []) {
    const entry = element('div', '', speaker === 'Toi' ? 'assistant-message assistant-user' : 'assistant-message');
    entry.append(element('strong', speaker), element('p', text));
    if (links.length) {
      const row = element('div', '', 'assistant-links');
      for (const result of links) {
        const anchor = element('a', result.label);
        anchor.href = result.productId ? productLink(result.productId) : new URL(result.path, location.href);
        row.append(anchor);
      }
      entry.append(row);
    }
    transcript.append(entry);
    if (transcript.children.length > 24) transcript.firstElementChild.remove();
    transcript.scrollTop = transcript.scrollHeight;
  }

  function start() {
    transcript.replaceChildren();
    recentProduct = '';
    message('Assistant', 'Bonjour ! Je peux retrouver une pièce, vérifier son prix, expliquer les tailles ou t’aider avec le panier.');
  }

  async function ask(question) {
    if (busy || !question) return;
    busy = true;
    submit.disabled = true;
    clear.disabled = true;
    input.value = '';
    message('Toi', question);
    try {
      const catalogue = await getCatalogue;
      const result = answerQuestion(question, catalogue, recentProduct);
      if (result.productId) recentProduct = result.productId;
      message('Assistant', result.text, result.links);
    } catch {
      const result = answerQuestion(question, null);
      message('Assistant', result.text, result.links);
    } finally {
      busy = false;
      submit.disabled = false;
      clear.disabled = false;
      input.focus();
    }
  }

  for (const suggestion of suggestions) {
    const button = element('button', suggestion, 'assistant-prompt');
    button.type = 'button';
    button.addEventListener('click', () => ask(suggestion));
    quick.append(button);
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const question = input.value.trim();
    if (question) void ask(question);
  });
  clear.addEventListener('click', () => { start(); input.focus(); });
  form.append(label, submit);
  target.append(title, transcript, quick, form, clear, privacy);
  start();
  return input;
}

export function setupAssistant(target, catalogue, productLink) {
  if (target) {
    mount(target, catalogue, productLink);
    return;
  }
  const dialog = element('dialog', '', 'assistant-dialog');
  const heading = element('h2', 'Assistant boutique');
  heading.id = 'assistant-dialog-title';
  dialog.setAttribute('aria-labelledby', heading.id);
  const launcher = element('button', 'Assistant', 'assistant-launch');
  launcher.type = 'button';
  launcher.setAttribute('aria-haspopup', 'dialog');
  const header = element('div', '', 'assistant-header');
  const close = element('button', '×', 'icon close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Fermer l’assistant');
  close.addEventListener('click', () => dialog.close());
  header.append(heading, close);
  const content = element('div', '', 'assistant-dialog-content');
  dialog.append(header, content);
  let input;
  launcher.addEventListener('click', () => {
    if (!input) input = mount(content, catalogue, productLink);
    dialog.showModal();
    input.focus();
  });
  document.body.append(dialog, launcher);
}
