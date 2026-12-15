#!/usr/bin/env node
// Supabase Auth e-mails from a centre's identity (plan BRC-r3 « E-mails », D7 = A; group G).
// Writes the four templates and prints the four subjects for one centre. It applies nothing
// to any Supabase project: the « new center » script (item 4) and the owner use its output.
// For English Hills' seed the output equals supabase/templates/*.html and the subjects of
// supabase/config.toml byte for byte (scripts/test-render-auth-templates.mjs).
//
//   node scripts/render-auth-templates.mjs --identity <identity.json> --out <directory>
//
// identity.json holds at least { "name", "short_name", "city" } (the record's fields).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TEMPLATE_KINDS = Object.freeze(['invite', 'magic_link', 'confirmation', 'recovery']);

const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function checked(identity) {
  for (const key of ['name', 'short_name']) {
    if (typeof identity?.[key] !== 'string' || !identity[key].trim()) throw new Error(`identity.${key} is required`);
    if (/[\u0000-\u001f\u007f-\u009f]/.test(identity[key])) throw new Error(`identity.${key} holds a control character`);
  }
  if (identity.city != null && (typeof identity.city !== 'string' || /[\u0000-\u001f\u007f-\u009f]/.test(identity.city))) throw new Error('identity.city is invalid');
  return identity;
}

/** → { templates: { invite: html, … }, subjects: { invite: text, … } } */
export function renderAuthTemplates(identity) {
  const id = checked(identity);
  const short = escapeHtml(id.short_name);
  const footer = `<p>${escapeHtml(id.name)}${id.city ? `, ${escapeHtml(id.city)}` : ''}</p>`;
  const link = (type, label) => `<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=${type}">${label}</a></p>`;
  const page = (kind, lines) => [...lines, footer, `<!-- eh-template: ${kind} -->`, ''].join('\n');
  const templates = {
    invite: page('invite', [
      `<h2>Bienvenue à ${short}</h2>`,
      '<p>Bonjour,</p>',
      `<p>${escapeHtml(id.name)} vous invite à activer votre compte sur son espace en ligne.</p>`,
      link('invite', 'Activer mon compte'),
      "<p>Ce lien est personnel et ne peut servir qu'une seule fois. S'il ne fonctionne plus, demandez une nouvelle invitation au centre.</p>",
      "<p>Si vous n'attendiez pas ce message, vous pouvez l'ignorer.</p>",
    ]),
    magic_link: page('magic_link', [
      `<h2>Accès à votre espace ${short}</h2>`,
      '<p>Bonjour,</p>',
      `<p>Voici votre lien pour accéder à votre espace ${short}.</p>`,
      link('email', 'Se connecter'),
      "<p>Ce lien ne peut servir qu'une seule fois. S'il ne fonctionne plus, demandez-en un nouveau depuis la page de connexion.</p>",
      "<p>Si vous n'attendiez pas ce message, ignorez-le : votre compte reste protégé.</p>",
    ]),
    confirmation: page('confirmation', [
      `<h2>Accès à votre espace ${short}</h2>`,
      '<p>Bonjour,</p>',
      `<p>Voici votre lien pour accéder à votre espace ${short} et terminer l'activation de votre compte.</p>`,
      link('email', 'Se connecter'),
      "<p>Ce lien ne peut servir qu'une seule fois. S'il ne fonctionne plus, demandez-en un nouveau depuis la page de connexion.</p>",
      "<p>Si vous n'attendiez pas ce message, ignorez-le.</p>",
    ]),
    recovery: page('recovery', [
      '<h2>Nouveau mot de passe</h2>',
      '<p>Bonjour,</p>',
      `<p>Vous avez demandé à choisir un nouveau mot de passe pour votre espace ${short}.</p>`,
      link('recovery', 'Choisir un nouveau mot de passe'),
      "<p>Ce lien ne peut servir qu'une seule fois. S'il ne fonctionne plus, utilisez « Mot de passe oublié ? » sur la page de connexion.</p>",
      "<p>Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe ne change pas.</p>",
    ]),
  };
  const subjects = {
    invite: `Votre invitation à l'espace ${id.short_name}`,
    magic_link: `Votre lien d'accès à l'espace ${id.short_name}`,
    confirmation: `Votre lien d'accès à l'espace ${id.short_name}`,
    recovery: `Choisir un nouveau mot de passe ${id.short_name}`,
  };
  return { templates, subjects };
}

/** The subjects as the [auth.email.template.*] lines of supabase/config.toml. */
export function subjectsToml(subjects) {
  const quote = (text) => `"${String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  return TEMPLATE_KINDS.map(kind => `[auth.email.template.${kind}]\nsubject = ${quote(subjects[kind])}\ncontent_path = "./supabase/templates/${kind}.html"\n`).join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
  const identityPath = arg('--identity'); const out = arg('--out');
  if (!identityPath || !out) {
    console.error('usage: node scripts/render-auth-templates.mjs --identity <identity.json> --out <directory>');
    process.exit(2);
  }
  const { templates, subjects } = renderAuthTemplates(JSON.parse(readFileSync(identityPath, 'utf8')));
  mkdirSync(out, { recursive: true });
  for (const kind of TEMPLATE_KINDS) writeFileSync(join(out, `${kind}.html`), templates[kind]);
  writeFileSync(join(out, 'subjects.toml'), subjectsToml(subjects));
  console.log(`Wrote ${TEMPLATE_KINDS.length} templates and subjects.toml to ${out}. Nothing was applied to any project.`);
}
