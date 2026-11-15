import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';

let scene;
let onScroll;

export default {
  id: 'about',
  title: 'About & Background',
  mount({ root, sm }) {
    root.innerHTML = `
      <div class="about-grid-bg" aria-hidden="true"></div>
      <section class="about">
        <div class="panel">
          <p class="kicker">About &amp; Background</p>
          <div class="about-title-row">
            <h1>Stella Nguyen</h1>
            <span class="about-legal-name"><span class="legal-tag">// LEGAL NAME</span> <strong>Nguyen Thi Tram Anh</strong></span>
          </div>
          <p class="about-role">3D Generalist &middot; Technical Artist &rarr; Real-Time Graphics &amp; XR</p>
          <p class="subtitle">
            A 3D Generalist with a Technical Artist mindset, experienced in building optimized 3D production pipelines
            for cross-platform and real-time environments. Specialized in stylized low-poly workflows, striving to
            support engineering teams by ensuring the seamless integration of artistic assets into Unity/UE5 and WebGL.
            Committed to contributing to high-quality interactive experiences through efficient visual processing and
            system optimization.
          </p>
          <div class="about-meta">
            <a href="mailto:stella.ng1704@gmail.com?subject=Inquiry%20%E2%80%94%20STELLALAB.DEV">stella.ng1704@gmail.com</a>
            <span aria-hidden="true">&middot;</span>
            <a href="https://stella-techart.webflow.io" target="_blank" rel="noopener">stella-techart.webflow.io</a>
            <span aria-hidden="true">&middot;</span>
            <a href="https://github.com/stellang1704" target="_blank" rel="noopener">github.com/stellang1704</a>
            <span aria-hidden="true">&middot;</span>
            <span>+84 904 832 876</span>
            <span aria-hidden="true">&middot;</span>
            <span>Vietnam</span>
          </div>
          <p class="timeline">Interior Architecture (Yonsei) &rarr; Professional CGI &rarr; Real-Time 3D &amp; Technical Art &rarr; Computational Graphics &amp; XR</p>
        </div>

        <div class="panel">
          <p class="kicker">01 // Capabilities</p>
          <h2>Core Skills &amp; Technical Art</h2>
          <div class="about-skill-list">
            <div class="about-skill-item">
              <h3>Asset Production</h3>
              <p>Specialized in Stylized Low-poly Modeling, Rigging/Skinning, UV Optimization, and PBR/Stylized Texturing for optimal real-time performance.</p>
            </div>
            <div class="about-skill-item">
              <h3>Game Engine Integration</h3>
              <p>Unity &amp; UE5 Scene Setup, Art-to-Engine Pipeline Architecture, and technical collaboration to integrate artistic assets with Developer scripts.</p>
            </div>
            <div class="about-skill-item">
              <h3>Technical Art</h3>
              <p>Workflow Automation (Python/Blender API), Shader Graph application, and Performance Optimization (Draw calls, Poly-count, Texture budgeting) for cross-platform environments.</p>
            </div>
            <div class="about-skill-item">
              <h3>Visual Effects (VFX)</h3>
              <p>Real-time Particle Systems, Cinematic Lighting, Post-processing, and visual feedback enhancement.</p>
            </div>
            <div class="about-skill-item">
              <h3>Collaboration &amp; Direction</h3>
              <p>Bridge-building between Art and Engineering; translating creative intent into technical requirements through clear communication with directors and developers.</p>
            </div>
          </div>
        </div>

        <div class="panel">
          <p class="kicker">02 // Toolchain</p>
          <h2>Software &amp; Pipeline Stack</h2>
          <div class="about-stack-grid">
            <div class="about-stack-card">
              <h3>Primary 3D &amp; Engines</h3>
              <p>Blender (Advanced Modeling &amp; Rigging), Unity (URP / Particle Systems), Unreal Engine 5.</p>
            </div>
            <div class="about-stack-card">
              <h3>Texturing &amp; Design</h3>
              <p>Adobe Photoshop, Figma, Adobe Illustrator.</p>
            </div>
            <div class="about-stack-card">
              <h3>Technical &amp; Scripting</h3>
              <p>Python (Blender API Automation), Shader Graph &amp; Material Editor, Three.js / GLSL.</p>
            </div>
            <div class="about-stack-card">
              <h3>Post-Production</h3>
              <p>Premiere Pro, After Effects (Cinematic Showreels &amp; Visual Feedback).</p>
            </div>
          </div>
        </div>

        <div class="panel">
          <p class="kicker">03 // Career History</p>
          <h2>Professional Experience</h2>

          <article class="about-exp">
            <div class="about-exp-head">
              <div>
                <h3>UA 3D Designer</h3>
                <p class="about-exp-org">Nexon Creative Studio</p>
              </div>
              <span class="about-exp-date">March 2026</span>
            </div>
            <ul>
              <li>Established an optimized 3D asset workflow in Blender, delivering multiple full-flow stylized props and characters (modeling, rigging, and texturing) under tight deadlines for rapid mobile iterations.</li>
              <li>Collaborated with a Developer to integrate 3D assets into a functional mobile shooting prototype in Unity, ensuring correct asset hierarchy and mesh optimization for real-time performance.</li>
              <li>Focused on engine-ready assets to produce engaging gameplay videos for User Acquisition (UA), while adhering to technical constraints for future playable ad integration.</li>
            </ul>
          </article>

          <article class="about-exp">
            <div class="about-exp-head">
              <div>
                <h3>CGI Artist</h3>
                <p class="about-exp-org">Love Tech &amp; Magic Studio</p>
              </div>
              <span class="about-exp-date">Nov 2022 &ndash; Freelancing</span>
            </div>
            <ul>
              <li>Built high-quality 3D assets and environments across styles &mdash; from realistic to stylized &mdash; for commercials and mixed-reality campaigns.</li>
              <li>Crafted lighting, materials, and composition to achieve cinematic realism and emotional impact.</li>
              <li>Integrated CGI with live-action footage through precise compositing and color matching.</li>
              <li>Collaborated closely with directors and production teams to define look development and storytelling direction.</li>
              <li>Delivered projects for international brands across advertising and product visualization.</li>
            </ul>
          </article>

          <article class="about-exp">
            <div class="about-exp-head">
              <div>
                <h3>3D Designer</h3>
                <p class="about-exp-org">Autonomous Inc</p>
              </div>
              <span class="about-exp-date">Jan 2022 &ndash; Sep 2025</span>
            </div>
            <ul>
              <li>Designed and rendered photorealistic product visuals and environments for digital campaigns.</li>
              <li>Developed interactive 3D scenes and metaverse experiences using Blender and Unity.</li>
              <li>Optimized real-time assets and materials for performance and fidelity in interactive applications.</li>
              <li>Worked cross-functionally with developers to integrate 3D assets into functional software builds.</li>
              <li>Combined technical and artistic workflows to create generative and motion-based visual effects.</li>
            </ul>
          </article>
        </div>

        <div class="panel">
          <p class="kicker">04 // Academic &amp; Foundations</p>
          <h2>Education, Honors &amp; Languages</h2>

          <article class="about-exp">
            <div class="about-exp-head">
              <div>
                <h3>Bachelor&rsquo;s Degree, Interior Architecture &amp; Built Environment</h3>
                <p class="about-exp-org">Yonsei University, South Korea &middot; Conferred as Nguyen Thi Tram Anh</p>
              </div>
              <span class="about-exp-date">Sep 2017 &ndash; Aug 2021</span>
            </div>
            <ul>
              <li>CGPA 3.73 / 4.5 (92.6 / 100) &mdash; spatial composition, architectural environments, lighting, and visual communication.</li>
              <li>Admission Scholarship for Excellent Foreign Student.</li>
              <li>Scholarship for Foreign Student from Retirement Faculty Association.</li>
            </ul>
          </article>

          <h2>Computer Science &amp; Mathematics</h2>
          <ul>
            <li>HarvardX CS50x &mdash; Introduction to Computer Science.</li>
            <li>Coursera &mdash; Linear Algebra, Calculus, Probability.</li>
            <li>Real-time graphics foundations &mdash; inverse-square radiometry, OpenGL camera back-projection, homogeneous forward kinematics, and ACES linear compositing.</li>
          </ul>

          <h2>Languages</h2>
          <div class="about-lang-row">
            <span><strong>English</strong> &mdash; Professional Working</span>
            <span><strong>Korean</strong> &mdash; Conversational</span>
            <span><strong>Chinese</strong> &mdash; Elementary</span>
          </div>
        </div>
      </section>

      <button type="button" class="back-to-top" id="about-top-btn" aria-label="Back to top">
        <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" />
        </svg>
        <span class="back-to-top-tip" aria-hidden="true">Back to top</span>
      </button>`;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141416);

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 50);
    camera.position.set(0, 0, 10);

    gsap.from('.about .panel', { y: 24, autoAlpha: 0, stagger: 0.1, duration: 0.55, ease: 'power2.out' });

    const topBtn = root.querySelector('#about-top-btn');
    const lastPanel = root.querySelector('.about .panel:last-child');
    onScroll = () => {
      topBtn.classList.toggle('is-visible', window.scrollY > 120);
      if (lastPanel) {
        const rect = lastPanel.getBoundingClientRect();
        const clampedBottom = Math.max(28, window.innerHeight - rect.bottom);
        topBtn.style.bottom = `${clampedBottom}px`;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    topBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    onScroll();

    sm.setView({ scene, camera });
  },
  unmount() {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    disposeObject(scene);
    scene = null;
  },
};
