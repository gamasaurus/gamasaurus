'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import type { Experience as Job, PersonalInfo, Project, Skill } from '@/types';
import './experience.css';

export interface ExperienceData {
  personal: PersonalInfo;
  projects: Project[];
  experiences: Job[];
  skills: Skill[];
  photoUrl?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const shortName = (name: string) => name.split(' ').slice(0, 2).join(' ');
const initials = (name: string) => name.split(' ').slice(0, 2).map(w => w[0]).join('');

export default function Experience({ personal, projects, experiences, skills, photoUrl }: ExperienceData) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    // three.js + the engine load only in the browser, after first paint
    import('./engine').then(({ startExperience }) => {
      if (cancelled || !rootRef.current) return;
      stop = startExperience(rootRef.current, {
        photoUrl,
        projects: projects.map(p => ({ ...p, slug: slugify(p.title), url: p.caseStudyUrl })),
      });
    });
    return () => { cancelled = true; stop?.(); };
  }, [photoUrl, projects]);

  const name = shortName(personal.name);
  const year = new Date().getFullYear();
  const bioSentences = personal.bio.split(/(?<=\.)\s+/);
  const toolkit = skills.filter(s => s.category === 'technical').slice(0, 7).map(s => s.name).join(' · ');
  const n = pad(projects.length);

  return (
    <div className="xp" ref={rootRef}>
      <div className="scan" />

      <div id="loader"><div className="load-box"><h2>LOADING</h2><div className="bar"><i id="ld" /></div><div className="pct" id="pct">000%</div></div></div>

      <header>
        <a href="#hero" className="logo gtxt">{name.toUpperCase()}</a>
        <nav className="nav"><a href="#contact" className="gtxt">LET&apos;S TALK<span className="dot" /></a><button id="openMenu" className="gtxt">MENU ☰</button></nav>
      </header>

      <div id="menu" aria-hidden="true">
        <span className="logo">{name.toUpperCase()}</span>
        <button className="close" id="closeMenu">CLOSE ✕</button>
        <div className="mlist">
          <a href="#hero" className="on"><span data-scramble>Home</span><span>01</span></a>
          <a href="#work"><span data-scramble>Work</span><span>02</span></a>
          <a href="#about"><span data-scramble>About</span><span>03</span></a>
          <a href="#experience"><span data-scramble>Experience</span><span>04</span></a>
          <a href="#contact"><span data-scramble>Contact</span><span>05</span></a>
          <Link href="/blog"><span data-scramble>Writing</span><span>06</span></Link>
          <div className="msocial">
            <a href={`mailto:${personal.email}`}><span>› Email</span></a>
            <a href={personal.linkedin} target="_blank" rel="noopener noreferrer"><span>› LinkedIn</span></a>
            <a href={personal.github} target="_blank" rel="noopener noreferrer"><span>› GitHub</span></a>
            <a href={personal.instagram} target="_blank" rel="noopener noreferrer"><span>› Instagram</span></a>
            <a href={`/${personal.cvUrl}`} target="_blank" rel="noopener noreferrer"><span>› Download CV</span></a>
          </div>
        </div>
        <div className="mfoot"><span>{personal.title}</span><span>©{year}</span></div>
      </div>

      <div id="hud" aria-hidden="true">
        <div className="tag">Selected work</div>
        <div className="count" id="hudIdx">[01/{n}]</div>
        <div className="row">
          <div className="l"><span className="name" id="hudName">{projects[0]?.title.toUpperCase()}</span></div>
          <div className="mid" id="hudDots" />
          <div className="r" id="hudRole">Role: {projects[0]?.role}</div>
        </div>
      </div>
      <div id="cur">View project</div>

      <div id="detail" role="dialog" aria-modal="true" aria-labelledby="dTitle" aria-hidden="true">
        <div className="d-bar">
          <button id="dBack">← Back to work</button>
          <span className="d-idx" id="dIdx">[01/{n}]</span>
          <button id="dClose">Close ✕</button>
        </div>
        <div className="d-scroll" id="dScroll" data-lenis-prevent>
          <div className="d-wrap">
            <div className="d-head">
              <div><h2 className="d-title" id="dTitle">Project</h2><p className="d-tagline" id="dTagline" /></div>
              <a className="d-visit" id="dVisit" href="#" target="_blank" rel="noopener noreferrer">Visit site ↗</a>
            </div>
            <dl className="d-meta">
              <div><dt>Year</dt><dd id="dYear" /></div>
              <div><dt>Live</dt><dd id="dClient" /></div>
              <div><dt>Role</dt><dd id="dRole" /></div>
              <div><dt>Stack</dt><dd id="dStack" /></div>
            </dl>
            <div className="d-media"><canvas id="dHero" width={1280} height={800} /></div>
            <section className="d-body">
              <h3>{'// Overview'}</h3>
              <div><p className="lead" id="dLead" /><div id="dText" /></div>
            </section>
            <div className="d-gallery">
              <div className="d-media"><canvas id="dG1" width={800} height={600} /></div>
              <div className="d-media"><canvas id="dG2" width={800} height={600} /></div>
            </div>
            <button className="d-next" id="dNext"><div><small>Next project</small><span id="dNextName" /></div><span>→</span></button>
          </div>
        </div>
      </div>

      <main>
        <section id="hero">
          <div className="hero-l gtxt">
            {/* two lines so a long name never runs into the bust */}
            <h1 data-scramble>{name.toUpperCase().split(' ')[0]}<br />{name.toUpperCase().split(' ').slice(1).join(' ')}</h1>
            <div className="sub"><span data-scramble>{'// SYSTEM ANALYST'}</span><span>©{year}</span></div>
          </div>
          <div className="hero-r gtxt" data-scramble>{personal.tagline}</div>
          <div className="hint">SCROLL ↓</div>
        </section>

        <section id="work" aria-label="Selected work">
          {projects.map(p => (
            <article key={p.id} className="project" data-img={p.imageUrl} data-name={p.title} data-role={p.role}>
              <a className="screen" href={p.caseStudyUrl} aria-label={`Open ${p.title}`} />
              <div className="sr-only"><h3>{p.title}</h3><p>{p.description}</p></div>
            </article>
          ))}
        </section>

        <section id="about">
          <div id="experience" className="xp-anchor" />
          <div className="stage" id="stage">
            <div className="st st-text gtxt" id="stAbout">
              <div className="blk">
                <div className="lbl" data-scramble>About me</div>
                {bioSentences.slice(0, 2).map(t => <p key={t} className="type" data-text={t} />)}
                <p className="xp-toolkit">Toolkit: {toolkit}</p>
              </div>
              <div className="blk" style={{ marginTop: 8 }}><a href={`/${personal.cvUrl}`} target="_blank" rel="noopener noreferrer">&gt; Download CV</a></div>
            </div>

            <div className="st st-text gtxt" id="stWho">
              <div className="blk">
                <div className="lbl" data-scramble>Experience</div>
                <ul className="xp-jobs">
                  {experiences.map(j => (
                    <li key={j.id}><b>{j.role}</b><span>{j.company}</span><i>{j.startYear}–{j.endYear}</i></li>
                  ))}
                </ul>
              </div>
              <div className="blk" style={{ marginTop: 8 }}><a href={personal.linkedin} target="_blank" rel="noopener noreferrer">&gt; Full profile on LinkedIn</a></div>
            </div>

            <div className="st st-contact" id="stContact">
              <div className="cbox gtxt">
                <i className="cm tl" /><i className="cm tr" /><i className="cm bl" /><i className="cm br" />
                <h2 data-scramble>Let&apos;s talk about<br />your next project</h2>
                <p><a href={`mailto:${personal.email}`}>Send me an email</a> and I&apos;ll<br />get back to you within 24hrs</p>
              </div>
              <nav className="clinks">
                <a href={personal.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a><span>·</span>
                <a href={personal.github} target="_blank" rel="noopener noreferrer">GitHub</a><span>·</span>
                <a href={`mailto:${personal.email}`}>Mail</a><span>·</span>
                <a href={personal.instagram} target="_blank" rel="noopener noreferrer">Instagram</a>
              </nav>
              <div className="cicon">{initials(personal.name)}</div>
              <div className="cfoot"><span>{personal.email}</span><span>{personal.name}</span><span>©{year}</span></div>
            </div>
          </div>
          <div id="contact" />
        </section>
      </main>
    </div>
  );
}
