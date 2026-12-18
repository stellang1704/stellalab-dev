# Scientific Content & Honesty Review

## Problem Statement

The portfolio is presented to the IMLEX admission committee, a panel of professors in imaging, optics, colour science, and related fields. They will read it the way they read an academic report. The portfolio does not claim new inventions. Its purpose is to show the author's study and hands-on practice. One wrong fact, one mis-stated formula, an uncited method, or a claim that overstates what the code actually does (for example, calling simulated data "measured") would undermine that purpose and the author's credibility.

The existing `verify:math` checks only show that the site's own code reproduces the numbers the site displays, because they share the same implementation. They do not show that the numbers, formulas, terminology, or interpretations are scientifically correct, or that the framing honestly separates what the author implemented from what was reused or simulated.

## Solution

Run a structured, evidence-based review of every scientific, quantitative, and biographical claim across the site, the CV PDF, and the README. Each claim is quoted verbatim into a claim ledger, checked against primary sources (CIE standards, textbooks, original papers), and graded on a fixed five-level scale. Key numbers are recomputed with an implementation independent of the site's code. A second, independent agent then reviews the three Pillars adversarially. The output is a findings report that the author approves before any content fix is ticketed. The review itself changes no content.

## User Stories

1. As the author, I want every scientific and quantitative claim on the site listed verbatim with its location, so that nothing a professor might question goes unexamined.
2. As the author, I want each claim graded as Correct, Imprecise, Wrong, Unverifiable, or Overclaim, so that I can prioritize fixes.
3. As the author, I want each grade backed by a named primary source (standard, textbook section, or paper), so that I can defend the content in an interview.
4. As the author, I want the Spectrum colorimetry (CIE 1931 observer, illuminant definitions, XYZ integration, chromaticity, CCT via McCamy, CIEDE2000 per Sharma et al., ColorChecker data, Jakob & Hanika spectral upsampling) checked against the original sources, so that the colour-science Pillar is technically sound.
5. As the author, I want the Spectrum numbers (ΔE00 values, chromaticities, CCTs, band-convergence results, the RGB-baseline negative control) recomputed independently with Python colour-science, so that agreement is not circular.
6. As the author, I want the Spatial Imaging camera model (pinhole intrinsics K, projection and back-projection, depth-versus-ray-length convention, calibration plane geometry, point-to-plane RMSE) checked against Hartley & Zisserman and recomputed independently with numpy, so that the imaging Pillar is correct.
7. As the author, I want the Spatial Imaging sensor-noise and accuracy claims checked for whether they are simulated or measured and labelled accordingly, so that synthetic results are never presented as physical measurements.
8. As the author, I want the Robotic Arm DH convention (standard versus modified/Craig), forward kinematics, inverse kinematics method, joint limits, and collision handling checked against the cited textbook and recomputed independently, so that the robotics Pillar is correct.
9. As the author, I want any number shown on the site whose provenance cannot be reproduced flagged as Unverifiable, with the reason, so that I never present a number I cannot back.
10. As the author, I want terminology and units checked (for example luminance versus brightness, chromaticity versus colour, nm sampling, metres versus pixels, degrees versus radians), so that wording is precise.
11. As the author, I want overclaiming language ("accurate", "real-time", "physically based", "measured", "novel", "state-of-the-art", "industry-grade") flagged wherever it lacks evidence or stated conditions, so that the portfolio reads as honest.
12. As the author, I want each Pillar checked for a clear separation of what I implemented, what I reused (libraries, datasets, published methods), and the known limitations, so that the committee sees genuine learning rather than inflated claims.
13. As the author, I want every reused method, dataset, and library cited, so that attribution is complete.
14. As the author, I want the About page, CGI project descriptions, README, and CV PDF checked for factual consistency (education, dates, certificates, tools, project descriptions, links), so that no two documents contradict each other.
15. As the author, I want every certificate and credential link checked to point to the stated credential, so that claims about coursework are verifiable by a reviewer.
16. As the author, I want CGI project descriptions checked for accurate tool, technique, and authorship statements, so that artistic work is described honestly.
17. As the author, I want a second agent running a different model to review the three Pillars blind, acting as a demanding professor, so that blind spots of the first reviewer are exposed.
18. As the author, I want the adversarial findings reconciled with the first-pass ledger, with any disagreements resolved by source evidence, so that the final verdict is not one model's opinion.
19. As the author, I want each finding to include a concrete suggested correction (wording, citation, or label), so that fixing is straightforward.
20. As the author, I want the review to be report-only and to wait for my approval before any fix issue is filed, so that I keep control over my own portfolio's content.
21. As the author, I want findings ranked by how visible and damaging they would be to a professor (Wrong and Overclaim before Imprecise), so that I fix the most important issues first.

## Implementation Decisions

- **Scope:** All user-facing text on every route (Home, the three HUD Pillars, CGI and its project details, About, 404), the CV PDF, and the README. Glossary, ADRs, and code comments are checked only where they state a number, a formula, or a citation that the site relies on.
- **Claim ledger:** One row per claim with location, verbatim quote, grade, primary source consulted, recomputation method and result, and suggested correction.
- **Grading scale:**

  | Grade | Meaning |
  |---|---|
  | Correct | Matches a primary source; wording and units are precise |
  | Imprecise | Right idea, but terminology, units, conditions, or scope are loose |
  | Wrong | Factually or mathematically incorrect |
  | Unverifiable | No primary source found, or the number cannot be reproduced |
  | Overclaim | States more than the implementation or evidence supports |

- **Honesty rubric** (the standard the content is judged against, not changes made by this review):
  1. Every measured or quantitative result states what it was measured on and under which conditions; simulated or synthetic data is labelled as such.
  2. Every reused method, dataset, or library is cited.
  3. Each Pillar makes clear what was implemented, what was reused, and its limitations.
  4. No promotional superlatives without evidence.
- **Independent recomputation:** Key numbers are recomputed outside the site's code: Python colour-science (the existing Spectrum reference environment) for colorimetry, and a fresh numpy implementation written from textbook formulas for the camera model and kinematics. Agreement thresholds follow the existing verification thresholds. A disagreement is a finding, never a reason to adjust the threshold.
- **Primary sources preferred:** CIE publications and tables, Sharma et al. 2005 (CIEDE2000), McCamy 1992 (CCT), Jakob & Hanika 2019 (spectral upsampling), Hartley & Zisserman (multiple view geometry), Craig or Spong (manipulator kinematics), and official ColorChecker reference data. Secondary sources (Wikipedia, blogs) may point to sources but are never the final evidence.
- **Adversarial pass:** A second agent on a different model, without access to the first-pass ledger, reviews the three Pillars as a demanding professor. Findings are then reconciled with the ledger, and disagreements are settled by source evidence.
- **Output and gate:** A consolidated findings report in the local scratchpad (never committed), ranked by severity. No content is edited. Fix issues are filed only after the author approves the specific findings.

## Testing Decisions

- A good check here is reproducible evidence: a cited source section or a recomputation script and its output that anyone can re-run. An assertion that "this looks right" does not count.
- Recomputation scripts are throwaway artifacts kept in the local scratchpad, unless the author later decides to promote one into the repository as a regression check.
- Prior art: `verify:math` and its thresholds, the Spectrum reference generators and `reference.json` produced with colour-science, and the existing copy-consistency unit test.

## Out of Scope

- Editing site content, the CV, or the README (fixes become separate approved issues).
- Restyling copy or redesigning pages.
- End-to-end browser testing (covered by #93).
- Extending the projects with new features or experiments.

## Further Notes

- `verify:math` shares code with the site, so it proves consistency, not correctness. This review deliberately breaks that circularity.
- The guiding principle is honesty over impressiveness: clearly stating "simulated", "reused", or "not yet done" strengthens a learning portfolio in front of professors.
