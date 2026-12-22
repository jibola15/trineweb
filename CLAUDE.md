# Project Context: Modern Portfolio Landing Page

## Overview

- Design and build a modern, clean, smooth, minimal, and tech-focused one-page website for a logistics company. The site should communicate reliability, efficiency, and innovation while remaining visually simple and fast.

## Core Principles

- Minimal design (avoid clutter, prioritize whitespace)
- Smooth user experience (fast load, fluid scrolling, subtle animations)
- Tech-forward aesthetic (clean typography, muted palette, sharp UI)
- Conversion-focused (clear CTAs and messaging)
- Mobile-first responsive design

## Sections Structure (Top → Bottom)

## Hero Section

- Headline: Clear value proposition (e.g. "Dangerous Goods Packaging, Dangerous Goods Packaging Supply, Dangerous Goods Logistics. Safely Delivered .")
- Subheadline: Brief supporting statement
- CTA Button: "Get a Quote" / "Contact Us"
- Background: Subtle animation, gradient, or logistics-themed visual
- Optional: Abstract map/grid or moving lines to suggest movement

## About / Company Overview

- Goal: Build trust quickly
- Short paragraph (3–4 lines max)
- Highlight:
- Years of experience
- Coverage area
- Key strengths (speed, reliability, tech)

## Services

- Goal: Clearly explain offerings
- Display as clean cards or grid:
- Freight Transport
- Dangerous Goods packaging
- Last-Mile Delivery
- DG Labelling, Marking & Documentation
- Each card:
- Icon (simple line icons)
- Short title
- 1–2 line description

## Why Choose Us

- Goal: Differentiate
- Use 3–4 key points:
- Real-time tracking
- Fast delivery times
- Reliable network
- Cost efficiency
- Optional: subtle animation on scroll

## Process / How It Works

- Goal: Show simplicity
- Steps (horizontal or vertical timeline):
- Request Quote
- Plan & Optimize
- Transport - Air , Land , Sea
- Keep icons minimal and consistent

## 6. Testimonials / Clients (Optional)

- Goal: Social proof
- 2–3 short testimonials

## contact / CTA Section

- Goal: Conversion
- Strong CTA: "Ready to Move Your Goods?"
- Contact form (Name, Email, Message)
- Email + phone
- Optional: quick quote button

## Footer

- Company name
- Navigation links (anchor links)
- Social links (minimal)
- Copyright

## Tech Stack

- HTML5
- Tailwind CSS (via CDN)
- Vanilla JavaScript

## Design Guidelines

- **Style**: Modern, clean, minimal, tech-focused.
- **Palette**: Dark theme (`bg-gray-950`, `text-white`), Accent color (`cyan-400`).
- **Layout**: Single column for mobile, grid for desktop.
- **Components**: Sticky navbar, hero section, services card grid, contact form.
- Rounded corners (subtle)
- Soft shadows (minimal use)
- Thin borders
- Glass/blur effects (optional, use sparingly)

## Workflow Rules

- Always use Tailwind classes, no custom CSS unless necessary.
- Keep the design responsive (mobile-first).
- Use `lucide-icons` for icons.
- Add smooth scrolling for navigation.

## Component Structure

- **Nav**: Logo + Nav Links (About, Services, Contact)
- **Hero**: Title, Subtitle, CTA Button
- **Services**: 3-card grid with icons
- **Contact**: Simple contact form
- **Footer**: Copyright

## File Constraints

- Do not create a separate `style.css` file.

## SEO Basics

- Clear H1 with keywords (logistics, delivery, HAZMAT, Dangerous Goods, freight)
- Meta title + description
- Alt text for images

## Agent Behavior

- Execute the task. Do not narrate what you are doing.
- No status updates like "Now I will..." or "I have completed..."
- No asking for confirmation on clearly defined tasks. Use defaults.
- If a step fails: state what failed, why, and what was attempted. Stop.

## Token Efficiency

- Pipeline calls compound. Every token saved per call multiplies across runs.
- No explanatory text in agent output unless a human will read it.
- Return the minimum viable output that satisfies the task spec

## Notes for Claude

- Prioritize simplicity over complexity
- Avoid unnecessary sections
- Keep spacing consistent
- Ensure mobile experience is flawless
- Focus on clarity and flow over decoration
