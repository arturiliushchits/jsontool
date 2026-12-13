# Лог взаємодії з AI

## 1. Архітектура, код та документація
- [Генерація специфікації spec.md, definition-of-done.md, checklist.md](https://share.gemini.google/wkWsut08cmb3) — поставлено задачу та визначено специфікації, функціональні можливості, архітектуру для того щоб AI систематизував усі надані дані (brain-storming) і оформив у вигляді готових документів.

- [Конфігурація Makefile, Biome, git-hooks, package.json](./sessions/0001-chat.md) — генерація скриптів збірки та Git-хуків, встановлення biome.

- [Реалізація бекенду та фронтенду за](./sessions/0002-chat.md): SQLite schema history, Ajv validators, export strategies, browser editor, Command/Observer/Flyweight patterns, share and export workflows. Створення тестів відкладено за вимогою цього етапу.

- [Реалізація тестів](./sessions/0003-chat.md): unit testing, integration testing, e2e testing, mutation testing.

- [Розділення на шари](./sessions/0004-chat.md): db repository.

- [Лог ID](./sessions/0005-chat.md): контекст на кожен запит + власний логер.

- [Аудит мутантів](./sessions/0006-chat.md): аудит мутантів, підсилення тестів, покриття гілок.

- [Історія AI до комітів з PR task4](./sessions/0007-chat.md): version & health ендпоінти, поділ скриптів міграції для бд, CI-скрипт.

- [Історія AI до комітів з PR task5](./sessions/0008-chat.md): перформанс і винесення бібліотеки.

## 2. Cтилістичні правки та перефразування
*Промпти цієї категорії використовувалися для виправлення граматики та формулювань, без впливу на технічну логіку:*
- [ADR на етапі task1](https://share.gemini.google/u7DVMMjm3qrO): Оптимізація формулювань та приведення у відповідність до шаблону `adr-template-minimal.md`.
