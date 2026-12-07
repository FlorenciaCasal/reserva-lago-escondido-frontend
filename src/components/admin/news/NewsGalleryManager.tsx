"use client";
import React from "react";
import MediaGalleryManager from "@/components/admin/media/MediaGalleryManager";
import { galleryOperations } from "@/lib/editorial-managers";
import { useEditorialManagers } from "@/components/admin/EditorialManagersContext";
export default function NewsGalleryManager({ newsId, readOnly = false }: { newsId: string; readOnly?: boolean }) {
 const persistence = useEditorialManagers("NEWS", newsId);
 return <div id="news-gallery" className="scroll-mt-24"><MediaGalleryManager readOnly={readOnly}
 title="Galería multimedia" description="Administra imagenes y videos de YouTube complementarios para el detalle publico de la novedad." emptyMessage="Todavia no hay elementos multimedia en la galeria."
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
