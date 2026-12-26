import { gsap } from 'gsap';
import { renderBackToTopButton, attachBackToTop } from '../core/backToTop.js';

let backToTop;

export default {
  id: 'about',
  title: 'About',
  mount({ root, sm }) {
    root.innerHTML = `
      <div class="cgi-dot-bg" aria-hidden="true"></div>
      <section class="about">
        <div class="panel">
          <div class="hud-kicker-row">
            <p class="kicker">01 // Profile</p>
            <button type="button" class="cv-download" aria-label="Download CV (PDF)" data-tip="Download CV (PDF)"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/></svg></button>
          </div>
          <div class="about-title-row">
            <h1>Stella Nguyen</h1>
            <span class="about-legal-name"><span class="legal-tag">// LEGAL NAME</span> <strong>Nguyen Thi Tram Anh</strong></span>
          </div>
          <p class="about-role">3D/CG Generalist &middot; Technical Artist &rarr; Real-Time Graphics, Imaging &amp; XR</p>
          <p class="subtitle">
            A 3D/CG generalist with a technical-artist mindset, strongest in Blender. Combines an architecture-trained
            eye for space and light with the habit of checking results against the math. Five years of production work
            in product CGI, mixed-reality visuals, and real-time 3D (Unity, Unreal Engine 5), with Python automation.
          </p>
          <p class="subtitle">
            Learns by taking on problems just beyond current knowledge: in 2026, completed CS50x and specializations in
            mathematics and in waves and optics while working full-time, and built three independent WebGL projects on spectral lighting,
            depth sensing, and kinematics, each with documented numerical checks against analytical or independent references where available. Aims to build
            research-level depth in imaging and light for XR, and brings a proven strength: turning ideas
            into working, well-tested real-time prototypes.
          </p>
          <div class="about-meta">
            <a href="mailto:stella.ng1704@gmail.com?subject=Inquiry%20%E2%80%94%20STELLALAB.DEV">stella.ng1704@gmail.com</a>
            <span aria-hidden="true">&middot;</span>
            <a href="https://github.com/stellang1704/stellalab-dev" target="_blank" rel="noopener">github.com/stellang1704/stellalab-dev</a>
            <span aria-hidden="true">&middot;</span>
            <span>+84 904 832 876</span>
            <span aria-hidden="true">&middot;</span>
            <span>Ho Chi Minh City, Vietnam</span>
          </div>
          <p class="timeline">Interior Architecture (Yonsei University) &rarr; Product CGI &amp; Mixed Reality &rarr; Real-Time 3D &amp; Technical Art &rarr; Imaging &amp; Light for XR</p>
        </div>

        <div class="panel">
          <p class="kicker">02 // Academic &amp; Foundations</p>
          <h2>Education &amp; Honors</h2>

          <article class="about-exp">
            <div class="about-exp-head">
              <div>
                <h3>BSc, Interior Architecture &amp; Built Environment</h3>
                <p class="about-exp-org">Yonsei University (College of Human Ecology), Seoul, South Korea &middot; Conferred as Nguyen Thi Tram Anh</p>
              </div>
              <span class="about-exp-date">Sep 2017 &ndash; Aug 2021</span>
            </div>
            <ul>
              <li>CGPA 92.6 / 100 (3.52 / 4.30), 127 credits. Graduation project (Integrated Graduation Project): A0.</li>
              <li>Coursework taken in English and Korean, both non-native languages (transcript: English Certification, Advanced).</li>
              <li>Admission Scholarship for Excellent Foreign Student; Retirement Faculty Association Scholarship.</li>
              <li>More than four years in Seoul, including six months of work there.</li>
            </ul>
          </article>

          <h2>Coursework &amp; Training</h2>
          <div class="about-skill-list">
            <div class="about-skill-item">
              <h3>Mathematics</h3>
              <p>Mathematics for Machine Learning and Data Science, DeepLearning.AI / Coursera: linear algebra, calculus, probability and statistics. <a href="https://www.coursera.org/account/accomplishments/specialization/JCU5OH4EVL1Y" target="_blank" rel="noopener">Certificate &#8599;</a> Yonsei: Introduction to Statistics (A0). Matrix methods applied in camera-projection and kinematics code; statistics in benchmark error metrics.</p>
            </div>
            <div class="about-skill-item">
              <h3>Programming &amp; Algorithms</h3>
              <p>CS50x, Harvard: ten problem sets and a final project covering C with manual memory management, data structures, algorithmic complexity, Python, and SQL. <a href="https://cs50.harvard.edu/certificates/c8852d4f-87ca-4daf-92d1-1388620602a3" target="_blank" rel="noopener">Certificate &#8599;</a> Yonsei: Computational Thinking and Software Programming (B+).</p>
            </div>
            <div class="about-skill-item">
              <h3>Graphics, Lighting &amp; Perception</h3>
              <p>Yonsei: Digital Fabrication (A+), Digital Design Media (A0), Digital Design Studio (A0), Visual Information Design (A0), Interactive Media Design (A&minus;), Building Illumination (B+), Environmental Psychology (A+).</p>
            </div>
            <div class="about-skill-item">
              <h3>Physics &amp; Electronics</h3>
              <p>Physics of Waves and Optics Specialization, Rice University / Coursera: oscillators and waves, light and materials, geometrical and physical optics. <a href="https://www.coursera.org/account/accomplishments/specialization/COEX5IDQLM4K" target="_blank" rel="noopener">Certificate &#8599;</a> Basic Electronics, BITS Pilani / Coursera. <a href="https://www.coursera.org/account/accomplishments/verify/RTI09V0JZPO7" target="_blank" rel="noopener">Certificate &#8599;</a> Covers oscillations and waves, electromagnetic plane waves, Fresnel equations and polarization, geometrical optics, interference and diffraction; applied, with colorimetry, the pinhole camera model, and static joint moments, in personal projects.</p>
            </div>
          </div>
        </div>

        <div class="panel">
          <p class="kicker">03 // Career History</p>
          <h2>Professional Experience</h2>

          <article class="about-exp">
            <div class="about-exp-head">
              <div>
                <h3>Associate Senior 3D Artist</h3>
                <p class="about-exp-org">Simpson Strong-Tie Vietnam &middot; Ho Chi Minh City &middot; Full-time</p>
              </div>
              <span class="about-exp-date">May 2026 &ndash; Present</span>
            </div>
            <ul>
              <li>Produce photorealistic visuals of structural connectors, anchors, and installation scenes for catalogs, websites, and trade shows in the US and European markets (3ds Max, V-Ray, Chaos Vantage), plus animated product intros in a new stylized direction.</li>
              <li>Work directly with US-based teams as clients, turning engineering and marketing briefs into visuals.</li>
              <li>Define a color-management standard (linear workflow, ACES and sRGB) across V-Ray, Chaos Vantage, and Blender, so renders stay consistent from tool to tool.</li>
              <li>Built Python (pymxs) tools for layer states and render workflows, now used by the six-person 3D team.</li>
              <li>Lead workflow R&amp;D: evaluate and introduce new tools and workflows, including Chaos Vantage and Blender-based pipelines; recognized by colleagues within the first six months.</li>
            </ul>
          </article>

          <article class="about-exp">
            <div class="about-exp-head">
              <div>
                <h3>UA 3D Designer</h3>
                <p class="about-exp-org">Nexon Creative Studio &middot; Ho Chi Minh City &middot; Full-time</p>
              </div>
              <span class="about-exp-date">Jan 2026 &ndash; Mar 2026</span>
            </div>
            <ul>
              <li>Built an optimized Blender workflow and delivered stylized props and characters (modeling, rigging, texturing) for rapid mobile iterations under tight deadlines.</li>
              <li>Integrated assets into a Unity mobile prototype with a developer, with correct hierarchy and mesh optimization for real-time performance.</li>
              <li>Produced engine-ready assets for user-acquisition videos.</li>
            </ul>
          </article>

          <article class="about-exp">
            <div class="about-exp-head">
              <div>
                <h3>CG Generalist (Core Team)</h3>
                <p class="about-exp-org">Love Tech &amp; Magic Studio &middot; Freelance, alongside full-time roles</p>
              </div>
              <span class="about-exp-date">Nov 2022 &ndash; Present</span>
            </div>
            <ul>
              <li>Main artist on product launch films and CGI for the Dreame Pocket Pro, Bambu Lab H2D and R1, Navimow X4, and Narwal Flow series. Studio clients also include Lamborghini, Samsung, Roborock, Eagle Brand, and Dentsu Redder.</li>
              <li>Contributed to the studio&rsquo;s internal R&amp;D on real-time and interactive visualization: procedural shaders and setups, viewport performance tuning, and product configurators built on transform and spatial math.</li>
              <li>Streamlined the hand-off from Blender to real-time platforms with clean asset hierarchies, UV and texture-baking workflows, and geometry optimization, removing recurring production bottlenecks.</li>
              <li>Produced most of the studio&rsquo;s visuals (renders, fake out-of-home (FOOH) videos, event and web content) from engineering CAD models, keeping geometry and materials true to the real product, plus animations explaining how mechanisms work.</li>
              <li>Owned shots end to end over four years: modeling, texturing, lighting, rendering, and compositing, in realistic and stylized looks.</li>
              <li>Range spans explainer films for robot vacuums, 3D printers, robotic lawn mowers, and laser cutters, as well as stylized brand CGI such as Eagle Brand.</li>
              <li>Created FOOH and mixed-reality pieces by placing CGI into real footage, matching light, perspective, camera motion, and color so it sits naturally in the scene.</li>
              <li>Shaped look and lighting with creative directors, aiming for cinematic realism and emotion, and turned their direction into concrete technical requirements.</li>
            </ul>
          </article>

          <article class="about-exp">
            <div class="about-exp-head">
              <div>
                <h3>3D Designer</h3>
                <p class="about-exp-org">Autonomous Inc &middot; Ho Chi Minh City &middot; Full-time</p>
              </div>
              <span class="about-exp-date">Jan 2022 &ndash; Dec 2025</span>
            </div>
            <ul>
              <li>Built interactive real-time 3D experiences in Unity and Blender, including metaverse environments for web and PC shared by many simultaneous users; one, made for the World Cup season, let a global audience watch matches live together with low latency.</li>
              <li>Set up baked lighting, lightmaps, and URP shaders for Unity scenes, balancing image quality against real-time frame rates.</li>
              <li>Optimized real-time assets and materials (draw calls, polygon count, texture budget) and integrated them into software builds with developers.</li>
              <li>Rendered photorealistic furniture, electronics, and consumer-goods visuals for global e-commerce campaigns from technical specifications, with PBR wood, fabric, and metal materials, at high volume with consistent quality.</li>
              <li>Wrote Python scripts that procedurally generated thousands of unique 3D NFT assets, and a second, generative-art NFT collection in p5.js; one project connected the NFTs to an AI back end so that holders could interact with them.</li>
            </ul>
          </article>
        </div>

        <div class="panel">
          <p class="kicker">04 // Capabilities</p>
          <h2>Full 3D/CG Pipeline &amp; Languages</h2>
          <div class="about-stack-grid">
            <div class="about-stack-card">
              <h3>Real-Time Graphics &amp; Shaders</h3>
              <p>Three.js / WebGL 2, custom GLSL shaders; Unity (URP, Shader Graph), Unreal Engine 5; real-time optimization (draw calls, polygon and texture budgets, glTF / Draco asset pipelines).</p>
            </div>
            <div class="about-stack-card">
              <h3>Lighting, Color Management &amp; Rendering</h3>
              <p>Spectral rendering and CIE colorimetry (XYZ, chromatic adaptation, &Delta;E00), ACES Filmic and sRGB color workflows, linear-space lighting and compositing, PBR material pipelines; Blender Cycles (path tracing), 3ds Max, V-Ray, Chaos Vantage.</p>
            </div>
            <div class="about-stack-card">
              <h3>Programming &amp; Math</h3>
              <p>Python (Blender bpy, pymxs, NumPy), JavaScript (ES6+, p5.js), C, SQL; 3D coordinate transforms, pinhole camera projection, forward and inverse kinematics (double-precision, Float64); Git, Vite.</p>
            </div>
            <div class="about-stack-card">
              <h3>Verification &amp; Testing</h3>
              <p>Results checked against analytical or independent references: ColorChecker colors and illuminant chromaticities against an independent colorimetry library and CIE tables, band-count convergence, calibration planes, negative controls, statistical error benchmarking, and automated tests in Node.js.</p>
            </div>
            <div class="about-stack-card">
              <h3>3D Production, BIM &amp; VFX</h3>
              <p>Blender (strongest): hard-surface and CAD modeling, stylized characters and props, rigging, UV optimization, animation. Revit (BIM), SketchUp; Unity particle systems; FOOH and mixed-reality matchmoving, multi-pass compositing, and motion graphics (After Effects, Premiere Pro, Photoshop).</p>
            </div>
            <div class="about-stack-card">
              <h3>CGI &amp; TVC Production</h3>
              <p>Product TVCs for technical products (robot vacuums, 3D printers, robotic lawn mowers, laser cutters); stylized character and brand CGI; CGI integrated into live-action footage for commercials; mechanism and feature explainer animations.</p>
            </div>
            <div class="about-stack-card">
              <h3>Graphic &amp; Visual Design</h3>
              <p>Photoshop, Illustrator, Figma, InDesign; key visuals, posters, social media content, UI layouts, brand identity, and presentation design.</p>
            </div>
            <div class="about-stack-card">
              <h3>Languages</h3>
              <p>Vietnamese (native), English (IELTS 8.0, 2026), Korean (conversational), Chinese (elementary), Japanese (basic).</p>
            </div>
          </div>
        </div>
      </section>

      ${renderBackToTopButton('about-top-btn')}`;

    gsap.set('.about .panel', { y: 24, autoAlpha: 0 });

    root.querySelector('.cv-download')?.addEventListener('click', () => window.open('/Stella-Nguyen-CV.pdf', '_blank', 'noopener'));

    backToTop = attachBackToTop(root, '#about-top-btn', () => root.querySelector('.about .panel:last-child'));

    sm.setBackdrop();
  },
  onReveal(reducedMotion = false) {
    gsap.to('.about .panel', {
      y: 0,
      autoAlpha: 1,
      stagger: reducedMotion ? 0 : 0.1,
      duration: reducedMotion ? 0 : 0.55,
      ease: 'power2.out',
      clearProps: 'transform,opacity,visibility',
    });
  },
  unmount() {
    backToTop?.destroy();
    backToTop = null;
  },
};
