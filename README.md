<div align="center">

# Gamalliel Sharon — Portfolio

**System Analyst · Indie Builder · Creative Technologist**

*Designing systems, products, and digital experiences that feel both structured and alive.*

[![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![three.js](https://img.shields.io/badge/three.js-WebGL-049ef4?logo=threedotjs&logoColor=white)](https://threejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)

[LinkedIn](https://www.linkedin.com/in/gamalliel-sharon-43ba851a4/) · [GitHub](https://github.com/gamasaurus) · [Instagram](https://instagram.com/gmllshrn) · [Email](mailto:gamallielsaragih@gmail.com)

</div>

---

## About

My personal portfolio: a single scroll through a sci-fi WebGL scene, built with Next.js and three.js.

I'm a System Analyst with 4 years of experience turning complex business processes into scalable digital solutions across manufacturing, insurance and enterprise environments. Outside corporate systems I build my own products: AI documentation tools, developer tools, game concepts and visual brands.

## What's inside

| Section | What you see |
| --- | --- |
| **Hero** | A voxel bust built from my portrait. It follows the mouse with a slight delay and glitch, over a flickering grid. |
| **Selected work** | Project screenshots as curved "screen" cards. Click one to open a full case study. |
| **About me** | A hologram workstation where a website assembles itself, piece by piece, as you scroll. |
| **Experience** | A ringed planet with a glowing network of cities, then a dive through its clouds and a landing. |
| **Contact** | A comms relay station under the planet's rings, sending signals into the sky. |
| **Writing** | A blog at `/blog` on system analysis, automation and indie building. |

The whole page runs through one post-processing pass: a light CRT fisheye, scanlines, chromatic aberration and glitch transitions between sections. Motion is toned down automatically when the visitor's system asks for *reduce motion*.

## Selected projects

- **[Aluria AI](https://aluria-ai.vercel.app)** (2026): an AI platform that generates BRDs, flow diagrams, use cases and technical docs for analysts and product teams.
- **[Dasiba Ban — Point of Sales](https://dasiba-ban.vercel.app)** (2024): a responsive POS system used in real business operations.
- **[Chamjo Design](https://chamjo.design)** (2020): an experimental design platform mixing visual identity, branding and modern web.

## Experience

| Role | Company | Years |
| --- | --- | --- |
| IT System Analyst | PT. Toyota Motor Manufacturing Indonesia | 2025 – Present |
| IT System Analyst | PT. Kalibesar Raya Utama | 2024 – 2025 |
| Capstone Project Advisor | Bangkit Academy | 2023 – 2025 |
| IT System Analyst | PT. Asuransi Sinar Mas | 2022 – 2024 |

## Tech stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **3D & motion:** three.js with custom GLSL shaders, Lenis smooth scroll
- **Styling:** Tailwind CSS 4 (blog), scoped CSS for the homepage experience
- **Blog:** Framer Motion

## Getting started

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

Other scripts:

```bash
npm run build   # production build
npm run start   # serve the production build
npm run lint    # ESLint
```

## Project structure

```
src/
├── app/
│   ├── page.tsx              # homepage: renders the WebGL experience with data from src/data
│   ├── layout.tsx            # root layout and metadata
│   └── blog/                 # blog (keeps its own navbar, cursor and smooth scroll)
├── components/
│   └── experience/
│       ├── Experience.tsx    # homepage markup (hero, work, about, experience, contact, menu)
│       ├── engine.js         # three.js scenes, post-processing, scroll timeline
│       └── experience.css    # homepage styles, scoped under .xp
└── data/                     # all content: personal info, projects, experience, skills, writing
public/
├── projects/                 # project screenshots used on the cards
├── profile/                  # portrait used to colour the hero voxel bust
└── cv/                       # downloadable CV
```

## Editing content

Everything on the page comes from `src/data/`, so no component code needs to change:

- `personal.ts`: name, title, tagline, bio, links, CV path
- `projects.ts`: project cards and case-study details (screenshot path, stack, role, live URL)
- `experience.ts`: the Experience list
- `skills.ts`: the toolkit line in About
- `writing.ts`: blog posts

To swap the hero portrait, replace the image in `public/profile/` and update the file name in `src/app/page.tsx`. If the new photo is framed differently, adjust the `PHOTO` constants in `engine.js` (head centre, top of hair, pixels per unit).

---

<div align="center">

Built by **Gamalliel Sharon Saragih** · © 2026

</div>
