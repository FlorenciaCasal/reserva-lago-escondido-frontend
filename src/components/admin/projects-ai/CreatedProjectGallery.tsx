"use client";

import React from "react";
import { EditorialVersionProvider } from "@/components/admin/EditorialVersionContext";
import ProjectGalleryManager from "@/components/admin/projects/ProjectGalleryManager";
import ProjectDocumentsManager from "@/components/admin/projects/ProjectDocumentsManager";
import { EditorialVersionCoordinator } from "@/lib/editorial-version";
import type { Project } from "@/types/project";

export type CreatedProjectContext = { project: Project; coordinator: EditorialVersionCoordinator };

export function createdProjectContext(project: Project, isEditor: boolean): CreatedProjectContext {
  const coordinator = new EditorialVersionCoordinator({
    mode: isEditor ? "own-draft" : "direct",
    contentType: "PROJECT",
    contentId: project.id,
  });
  coordinator.replaceFromLoadedData(project.editorialRevision, () => {});
  return { project, coordinator };
}

export default function CreatedProjectGallery({ created }: { created: CreatedProjectContext }) {
  return <EditorialVersionProvider value={created.coordinator}>
    <ProjectGalleryManager projectId={created.project.id} />
  </EditorialVersionProvider>;
}

export function CreatedProjectDocuments({ created }: { created: CreatedProjectContext }) {
  return <EditorialVersionProvider value={created.coordinator}>
    <ProjectDocumentsManager projectId={created.project.id} />
  </EditorialVersionProvider>;
}
