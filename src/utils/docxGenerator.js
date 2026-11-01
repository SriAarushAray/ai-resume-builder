import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from "docx";

export const generateDocxDocument = (resumeData) => {
  const {
    personal = {},
    skills = [],
    groupedSkills = [],
    showGroupedSkills = false,
    education = {},
    experiences = [],
    projects = [],
    achievements = [],
    certificates = [],
    publications = [],
    responsibilities = []
  } = resumeData || {};

  const children = [];

  // 1. HEADER SECTION (Name and Title)
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 60 },
      children: [
        new TextRun({
          text: personal.fullName || "Your Name",
          bold: true,
          size: 28, // 14pt
          font: "Arial"
        })
      ]
    })
  );

  // Contact Details Row
  const contactParts = [];
  if (personal.email) contactParts.push(personal.email);
  if (personal.phone) contactParts.push(personal.phone);
  if (personal.location) contactParts.push(personal.location);

  const socialParts = [];
  if (personal.linkedin) socialParts.push(personal.linkedin);
  if (personal.github) socialParts.push(personal.github);
  if (personal.portfolio) socialParts.push(personal.portfolio);

  const contactLine = contactParts.join("  |  ");
  const socialLine = socialParts.join("  |  ");

  if (contactLine) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 40 },
        children: [
          new TextRun({
            text: contactLine,
            size: 19, // 9.5pt
            font: "Arial"
          })
        ]
      })
    );
  }

  if (socialLine) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 120 },
        children: [
          new TextRun({
            text: socialLine,
            size: 19, // 9.5pt
            font: "Arial"
          })
        ]
      })
    );
  }

  // Divider line after Header
  children.push(
    new Paragraph({
      border: {
        bottom: {
          color: "cccccc",
          space: 1,
          value: "single",
          size: 6
        }
      },
      spacing: { before: 60, after: 120 }
    })
  );

  // Helper function to add a Section Heading
  const addSectionHeading = (title) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
        border: {
          bottom: {
            color: "333333",
            space: 2,
            value: "single",
            size: 8
          }
        },
        children: [
          new TextRun({
            text: title.toUpperCase(),
            bold: true,
            size: 22, // 11pt
            color: "333333",
            font: "Arial"
          })
        ]
      })
    );
  };

  // 2. PROFESSIONAL SUMMARY
  if (personal.summary?.trim()) {
    addSectionHeading("Professional Summary");
    children.push(
      new Paragraph({
        spacing: { before: 60, after: 120 },
        alignment: AlignmentType.JUSTIFY,
        children: [
          new TextRun({
            text: personal.summary,
            size: 20, // 10pt
            font: "Arial"
          })
        ]
      })
    );
  }

  // 3. TECHNICAL SKILLS
  const filteredSkills = skills.filter((skill) => Boolean(skill?.trim()));
  if (filteredSkills.length > 0) {
    addSectionHeading("Technical Skills");

    if (showGroupedSkills && groupedSkills?.length > 0) {
      groupedSkills.forEach((group) => {
        if (group.category && group.items && group.items.length > 0) {
          children.push(
            new Paragraph({
              spacing: { before: 40, after: 40 },
              children: [
                new TextRun({
                  text: `${group.category}: `,
                  bold: true,
                  size: 20,
                  font: "Arial"
                }),
                new TextRun({
                  text: group.items.join(", "),
                  size: 20,
                  font: "Arial"
                })
              ]
            })
          );
        }
      });
    } else {
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 120 },
          children: [
            new TextRun({
              text: filteredSkills.join("  ·  "),
              size: 20,
              font: "Arial"
            })
          ]
        })
      );
    }
  }

  // 4. WORK EXPERIENCE
  const filteredExperiences = experiences.filter(
    (exp) => exp?.company?.trim() || exp?.role?.trim() || exp?.duration?.trim()
  );
  if (filteredExperiences.length > 0) {
    addSectionHeading("Experience");
    filteredExperiences.forEach((exp) => {
      // Job title and company row
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          children: [
            new TextRun({
              text: exp.company || "Company",
              bold: true,
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: exp.role ? `  |  ${exp.role}` : "",
              italic: true,
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: exp.duration ? `   (${exp.duration})` : "",
              size: 20,
              color: "666666",
              font: "Arial"
            })
          ]
        })
      );

      // Bullet points
      if (Array.isArray(exp.points) && exp.points.some(p => p?.trim())) {
        exp.points
          .filter(p => p?.trim())
          .forEach((point) => {
            children.push(
              new Paragraph({
                bullet: { level: 0 },
                spacing: { before: 40, after: 40 },
                children: [
                  new TextRun({
                    text: point,
                    size: 20,
                    font: "Arial"
                  })
                ]
              })
            );
          });
      } else if (exp.description) {
        children.push(
          new Paragraph({
            spacing: { before: 40, after: 60 },
            children: [
              new TextRun({
                text: exp.description,
                size: 20,
                font: "Arial"
              })
            ]
          })
        );
      }
    });
  }

  // 5. PROJECTS
  const filteredProjects = projects.filter(
    (p) => p?.title?.trim() || p?.technologies?.trim() || (Array.isArray(p?.points) && p.points.some(pt => pt?.trim()))
  );
  if (filteredProjects.length > 0) {
    addSectionHeading("Projects");
    filteredProjects.forEach((proj) => {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          children: [
            new TextRun({
              text: proj.title || "Project",
              bold: true,
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: proj.technologies ? `  |  Technologies: ${proj.technologies}` : "",
              italic: true,
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: proj.duration ? `   (${proj.duration})` : "",
              size: 20,
              color: "666666",
              font: "Arial"
            })
          ]
        })
      );

      if (Array.isArray(proj.points) && proj.points.some(pt => pt?.trim())) {
        proj.points
          .filter(pt => pt?.trim())
          .forEach((point) => {
            children.push(
              new Paragraph({
                bullet: { level: 0 },
                spacing: { before: 40, after: 40 },
                children: [
                  new TextRun({
                    text: point,
                    size: 20,
                    font: "Arial"
                  })
                ]
              })
            );
          });
      }
    });
  }

  // 6. EDUCATION
  if (education.college?.trim()) {
    addSectionHeading("Education");
    children.push(
      new Paragraph({
        spacing: { before: 60, after: 120 },
        children: [
          new TextRun({
            text: education.college,
            bold: true,
            size: 20,
            font: "Arial"
          }),
          new TextRun({
            text: education.degree ? `  |  ${education.degree}` : "",
            size: 20,
            font: "Arial"
          }),
          new TextRun({
            text: education.course ? ` in ${education.course}` : "",
            size: 20,
            font: "Arial"
          }),
          new TextRun({
            text: education.year ? `  |  Graduation: ${education.year}` : "",
            size: 20,
            font: "Arial"
          }),
          new TextRun({
            text: education.gpa ? `  |  GPA: ${education.gpa}` : "",
            size: 20,
            font: "Arial"
          })
        ]
      })
    );
  }

  // 7. CERTIFICATIONS
  const filteredCerts = certificates.filter((c) => c?.name?.trim() || c?.issuer?.trim());
  if (filteredCerts.length > 0) {
    addSectionHeading("Certifications");
    filteredCerts.forEach((cert) => {
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 60 },
          children: [
            new TextRun({
              text: cert.name || "Certification",
              bold: true,
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: cert.issuer ? `  |  ${cert.issuer}` : "",
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: cert.year ? `   (${cert.year})` : "",
              size: 20,
              color: "666666",
              font: "Arial"
            })
          ]
        })
      );
    });
  }

  // 8. ACHIEVEMENTS
  const filteredAchievements = achievements.filter((a) => a?.title?.trim() || a?.description?.trim());
  if (filteredAchievements.length > 0) {
    addSectionHeading("Achievements");
    filteredAchievements.forEach((ach) => {
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 60 },
          children: [
            new TextRun({
              text: ach.title || "Achievement",
              bold: true,
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: ach.description ? `  |  ${ach.description}` : "",
              size: 20,
              font: "Arial"
            })
          ]
        })
      );
    });
  }

  // 9. PUBLICATIONS
  const filteredPubs = publications.filter((p) => p?.title?.trim() || p?.description?.trim());
  if (filteredPubs.length > 0) {
    addSectionHeading("Publications");
    filteredPubs.forEach((pub) => {
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 60 },
          children: [
            new TextRun({
              text: pub.title || "Publication",
              bold: true,
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: pub.description ? `  |  ${pub.description}` : "",
              size: 20,
              font: "Arial"
            })
          ]
        })
      );
    });
  }

  // 10. RESPONSIBILITIES
  const filteredResps = responsibilities.filter((r) => r?.role?.trim() || r?.organization?.trim());
  if (filteredResps.length > 0) {
    addSectionHeading("Responsibilities");
    filteredResps.forEach((resp) => {
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 60 },
          children: [
            new TextRun({
              text: resp.role || "Role",
              bold: true,
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: resp.organization ? `  |  ${resp.organization}` : "",
              size: 20,
              font: "Arial"
            }),
            new TextRun({
              text: resp.description ? `  |  ${resp.description}` : "",
              size: 20,
              font: "Arial"
            })
          ]
        })
      );
    });
  }

  return new Document({
    sections: [
      {
        properties: {},
        children: children
      }
    ]
  });
};

export const triggerDocxDownload = async (resumeData, filename = "resume.docx") => {
  try {
    const doc = generateDocxDocument(resumeData);
    const blob = await Packer.toBlob(doc);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error("Failed to generate Word document:", error);
    alert("An error occurred while generating the Word document. Please try again.");
  }
};
