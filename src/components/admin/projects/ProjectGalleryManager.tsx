"use client";
import React from "react";
import MediaGalleryManager from "@/components/admin/media/MediaGalleryManager";
import { galleryOperations } from "@/lib/editorial-managers";
import { useEditorialManagers } from "@/components/admin/EditorialManagersContext";
export default function ProjectGalleryManager({ projectId, readOnly = false }: { projectId: string; readOnly?: boolean }) {
 const persistence = useEditorialManagers("PROJECT", projectId);
 return <div id="project-gallery" className="scroll-mt-24"><MediaGalleryManager readOnly={readOnly}
 title="Galería multimedia" description="Administra imagenes y videos de YouTube asociados al proyecto sin reemplazar el medio principal." emptyMessage="Todavia no hay elementos multimedia asociados a este proyecto."
 loadItems={React.useCallback(() => persistence.listGallery(), [persistence])}
 createItem={React.useCallback((input) => persistence.saveGallery(input), [persistence])}
 updateItem={React.useCallback((itemId, input) => persistence.saveGallery(input, itemId), [persistence])}
 deleteItem={React.useCallback((itemId) => persistence.removeGallery(itemId), [persistence])}
 uploadImage={React.useCallback((file) => persistence.upload(file), [persistence])}
 batch={(operation) => persistence.batch((scope) => operation(galleryOperations(scope)))}
 reorderItem={(item, order) => persistence.reorderGallery(item, order)}
 replaceImage={(item, file) => persistence.replaceGallery(item, file)}
 /></div>;
}
