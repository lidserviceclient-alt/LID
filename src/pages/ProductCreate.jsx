import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Save, Loader2, Info, Layers, DollarSign, Package, Image as ImageIcon, BarChart } from "lucide-react";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import Label from "../components/ui/Label";
import Button from "../components/ui/Button";
import Select from "../components/ui/Select";
import Toggle from "../components/ui/Toggle";
import { backofficeApi } from "../services/api";
import { useCategoriesResolver } from "../resolvers/categoriesResolver.js";
import { isDuplicateUploadItem, emptyUploadMessage, skippedUploadNotice } from "../utils/uploadResult.js";
import ProductWeightField from "../components/products/ProductWeightField.jsx";
import { weightInputError, weightPayload } from "../utils/productWeight.js";

const parseSecondaryImageUrls = (raw) =>
  `${raw ?? ""}`
    .split(/[|,;]/)
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

export default function ProductCreate() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const mainImageInputRef = useRef(null);
  const secondaryImagesInputRef = useRef(null);
  const [imageUploading, setImageUploading] = useState(false);
  const categoriesEntry = useCategoriesResolver(0, 200);
  const categories = Array.isArray(categoriesEntry.data?.content) ? categoriesEntry.data.content : [];
  const categoriesLoading = categoriesEntry.loading;

  const [formData, setFormData] = useState({
    name: "",
    referenceProduitPartenaire: "",
    ean: "",
    description: "",
    mainImageUrl: "",
    secondaryImageUrls: "",
    brand: "",
    price: "",
    weight: "",
    weightUnit: "KG",
    lengthCm: "",
    widthCm: "",
    heightCm: "",
    status: "ACTIVE", // ACTIVE, DRAFT, ARCHIVED
    category: "",
    stock: 0,
    isFeatured: false,
    isBestSeller: false
  });

  useEffect(() => {
    if (categoriesEntry.error) {
      setError(categoriesEntry.error);
    }
  }, [categoriesEntry.error]);

  useEffect(() => {
    if (!categories.length) return;
    setFormData((prev) => {
      if (prev.category) return prev;
      return { ...prev, category: categories[0]?.id || "" };
    });
  }, [categories]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const uploadMainImage = async (file) => {
    if (!file || imageUploading) return;
    setImageUploading(true);
    setError("");
    try {
      let res;
      try {
        res = await backofficeApi.uploadMedia(file, "products");
      } catch (err) {
        const message = err?.message || "";
        if (!message.toLowerCase().includes("existe déjà") || !window.confirm(`${message}\n\nVoulez-vous écraser cette image ?`)) {
          throw err;
        }
        res = await backofficeApi.uploadMedia(file, "products", { overwrite: true });
      }
      const url = `${res?.url || ""}`.trim();
      if (!url) throw new Error("Upload terminé, mais URL manquante.");
      setFormData((prev) => ({ ...prev, mainImageUrl: url }));
    } catch (err) {
      setError(err?.message || "Upload de l'image impossible.");
    } finally {
      setImageUploading(false);
    }
  };

  const uploadSecondaryImages = async (files) => {
    const selected = Array.from(files || []).filter(Boolean);
    if (!selected.length || imageUploading) return;
    setImageUploading(true);
    setError("");
    try {
      let res = await backofficeApi.uploadMediaBulk(selected, "products");
      const duplicateCount = (Array.isArray(res?.files) ? res.files : [])
        .filter(isDuplicateUploadItem).length;
      if (duplicateCount > 0 && window.confirm(`${duplicateCount} image(s) portent déjà le même nom. Voulez-vous les écraser ?`)) {
        res = await backofficeApi.uploadMediaBulk(selected, "products", { overwrite: true });
      }
      const urls = (Array.isArray(res?.files) ? res.files : [])
        .filter((item) => item?.success && item?.file?.url)
        .map((item) => item.file.url);
      if (!urls.length) throw new Error(emptyUploadMessage(res));
      const skippedNotice = skippedUploadNotice(res);
      if (skippedNotice) setError(skippedNotice);
      setFormData((prev) => {
        const current = parseSecondaryImageUrls(prev.secondaryImageUrls);
        return { ...prev, secondaryImageUrls: [...current, ...urls].join("|") };
      });
    } catch (err) {
      setError(err?.message || "Upload des images impossible.");
    } finally {
      setImageUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      if (!formData.category) {
        throw new Error("Veuillez sélectionner une catégorie.");
      }

      const price = Number(formData.price);
      if (!Number.isFinite(price)) {
        throw new Error("Veuillez renseigner un prix valide.");
      }

      const weightError = weightInputError(formData.weight, formData.weightUnit);
      if (weightError) {
        throw new Error(`Poids : ${weightError}`);
      }

      const stock = formData.stock === "" || formData.stock === null || formData.stock === undefined ? null : Number(formData.stock);
      if (stock !== null && !Number.isFinite(stock)) {
        throw new Error("Veuillez renseigner un stock valide.");
      }

      const payload = {
        name: formData.name,
        referenceProduitPartenaire: formData.referenceProduitPartenaire,
        ean: formData.ean || null,
        description: formData.description || null,
        mainImageUrl: formData.mainImageUrl || null,
        secondaryImageUrls: parseSecondaryImageUrls(formData.secondaryImageUrls),
        brand: formData.brand || null,
        price,
        ...weightPayload(formData.weight, formData.weightUnit),
        lengthCm: formData.lengthCm === "" ? null : Number(formData.lengthCm),
        widthCm: formData.widthCm === "" ? null : Number(formData.widthCm),
        heightCm: formData.heightCm === "" ? null : Number(formData.heightCm),
        status: formData.status,
        category: formData.category,
        stock,
        isFeatured: Boolean(formData.isFeatured),
        isBestSeller: Boolean(formData.isBestSeller)
      };

      await backofficeApi.createProduct(payload);
      
      navigate("/products");
    } catch (err) {
      setError(err?.message || "Une erreur est survenue lors de la création du produit.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-[1600px] space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <Button 
            type="button"
            variant="outline" 
            size="icon" 
            onClick={() => navigate("/products")}
            className="h-10 w-10 rounded-full"
          >
            <ArrowLeft size={20} />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Nouveau produit</h1>
            <p className="text-muted-foreground">Créez un nouveau produit et configurez ses options.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" onClick={() => navigate("/products")}>
            Annuler
          </Button>
          <Button type="submit" disabled={loading} className="gap-2">
            {loading ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
            Enregistrer le produit
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-destructive/10 p-4 text-destructive border border-destructive/20">
          <p className="flex items-center gap-2">
            <Info size={16} />
            {error}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Main Content (Left Column) */}
        <div className="space-y-8 lg:col-span-2">
          
          {/* General Info */}
          <Card className="p-6">
            <div className="mb-6 flex items-center gap-2 border-b border-border pb-4">
              <Info className="text-primary" size={20} />
              <h2 className="text-lg font-semibold">Informations générales</h2>
            </div>
            
            <div className="space-y-6">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="name" required>Nom du produit</Label>
                  <Input 
                    id="name" 
                    name="name" 
                    placeholder="Ex: Chaussures de sport Nike" 
                    value={formData.name} 
                    onChange={handleChange}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="brand">Marque</Label>
                  <Input 
                    id="brand" 
                    name="brand" 
                    placeholder="Ex: Nike, Adidas..." 
                    value={formData.brand} 
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <textarea
                  id="description"
                  name="description"
                  rows={6}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-y"
                  placeholder="Décrivez votre produit en détail..."
                  value={formData.description}
                  onChange={handleChange}
                />
                <p className="text-xs text-muted-foreground">
                  Une bonne description aide vos clients à mieux comprendre le produit.
                </p>
              </div>
            </div>
          </Card>

          {/* Media */}
          <Card className="p-6">
            <div className="mb-6 flex items-center gap-2 border-b border-border pb-4">
              <ImageIcon className="text-primary" size={20} />
              <h2 className="text-lg font-semibold">Médias</h2>
            </div>
            
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="mainImageUrl">Lien de l'image principale</Label>
                <div className="flex gap-2">
                  <Input
                    id="mainImageUrl"
                    name="mainImageUrl"
                    type="url"
                    placeholder="https://cdn.exemple.com/image.jpg"
                    value={formData.mainImageUrl}
                    onChange={handleChange}
                  />
                  <Button type="button" variant="outline" onClick={() => mainImageInputRef.current?.click()} disabled={imageUploading}>
                    {imageUploading ? "Upload..." : "Uploader"}
                  </Button>
                  <input
                    ref={mainImageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      uploadMainImage(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Collez une URL ou uploadez une image. Sans image, le catalogue affichera l'image par défaut.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="secondaryImageUrls">Liens des images secondaires</Label>
                <div className="flex gap-2">
                  <Input
                    id="secondaryImageUrls"
                    name="secondaryImageUrls"
                    type="text"
                    placeholder="https://cdn.exemple.com/a.jpg|https://cdn.exemple.com/b.jpg"
                    value={formData.secondaryImageUrls}
                    onChange={handleChange}
                  />
                  <Button type="button" variant="outline" onClick={() => secondaryImagesInputRef.current?.click()} disabled={imageUploading}>
                    Ajouter
                  </Button>
                  <input
                    ref={secondaryImagesInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      uploadSecondaryImages(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">Séparez plusieurs URLs avec `|`.</p>
              </div>

              {formData.mainImageUrl ? (
                <div className="rounded-xl border border-border bg-muted/20 p-3">
                  <img
                    src={formData.mainImageUrl}
                    alt=""
                    className="h-48 w-full rounded-lg object-contain bg-white"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.style.display = "none";
                    }}
                  />
                </div>
              ) : null}
            </div>
          </Card>

          {/* Pricing */}
          <Card className="p-6">
            <div className="mb-6 flex items-center gap-2 border-b border-border pb-4">
              <DollarSign className="text-primary" size={20} />
              <h2 className="text-lg font-semibold">Prix & Taxes</h2>
            </div>
            
            <div className="mb-6 grid gap-4 md:grid-cols-4">
              <ProductWeightField
                id="productWeight"
                value={formData.weight}
                unit={formData.weightUnit}
                onChange={({ value, unit }) => setFormData((prev) => ({ ...prev, weight: value, weightUnit: unit }))}
              />
              <div className="space-y-2">
                <Label htmlFor="lengthCm">Longueur (cm)</Label>
                <Input id="lengthCm" name="lengthCm" type="number" min="0" step="0.1" value={formData.lengthCm} onChange={handleChange} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="widthCm">Largeur (cm)</Label>
                <Input id="widthCm" name="widthCm" type="number" min="0" step="0.1" value={formData.widthCm} onChange={handleChange} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="heightCm">Hauteur (cm)</Label>
                <Input id="heightCm" name="heightCm" type="number" min="0" step="0.1" value={formData.heightCm} onChange={handleChange} />
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="price" required>Prix de vente (TTC)</Label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-muted-foreground">€</span>
                  <Input 
                    id="price" 
                    name="price" 
                    type="number" 
                    min="0" 
                    step="0.01" 
                    className="pl-8"
                    placeholder="0.00" 
                    value={formData.price} 
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* Inventory */}
          <Card className="p-6">
            <div className="mb-6 flex items-center gap-2 border-b border-border pb-4">
              <Package className="text-primary" size={20} />
              <h2 className="text-lg font-semibold">Inventaire & Codes</h2>
            </div>
            
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="referenceProduitPartenaire" required>Référence (SKU)</Label>
                <Input 
                  id="referenceProduitPartenaire" 
                  name="referenceProduitPartenaire" 
                  placeholder="REF-001" 
                  value={formData.referenceProduitPartenaire} 
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ean">Code-barres (EAN)</Label>
                <Input 
                  id="ean" 
                  name="ean" 
                  placeholder="Auto" 
                  value={formData.ean} 
                  onChange={handleChange}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="stock">Stock initial</Label>
                <Input 
                  id="stock" 
                  name="stock" 
                  type="number" 
                  min="0"
                  placeholder="0" 
                  value={formData.stock} 
                  onChange={handleChange}
                />
              </div>
            </div>
          </Card>
        </div>

        {/* Sidebar (Right Column) */}
        <div className="space-y-8 lg:col-span-1">
          
          {/* Status */}
          <Card className="p-6">
            <div className="mb-6 flex items-center gap-2 border-b border-border pb-4">
              <BarChart className="text-primary" size={20} />
              <h2 className="text-lg font-semibold">État</h2>
            </div>
            
            <div className="space-y-6">
              <div className="space-y-2">
                <Label>Statut du produit</Label>
                <Select 
                  value={formData.status} 
                  onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value }))}
                  options={[
                    { value: "ACTIVE", label: "Actif (Publié)" },
                    { value: "DRAFT", label: "Brouillon" },
                    { value: "ARCHIVED", label: "Archivé" }
                  ]}
                />
              </div>
              <div className="space-y-4">
                <Toggle
                  label="Produit en phare"
                  checked={Boolean(formData.isFeatured)}
                  onChange={(next) => setFormData((prev) => ({ ...prev, isFeatured: next }))}
                />
                <Toggle
                  label="Best seller"
                  checked={Boolean(formData.isBestSeller)}
                  onChange={(next) => setFormData((prev) => ({ ...prev, isBestSeller: next }))}
                />
              </div>
            </div>
          </Card>

          {/* Organization */}
          <Card className="p-6">
            <div className="mb-6 flex items-center gap-2 border-b border-border pb-4">
              <Layers className="text-primary" size={20} />
              <h2 className="text-lg font-semibold">Organisation</h2>
            </div>
            
            <div className="space-y-6">
              <div className="space-y-2">
                <Label>Catégorie</Label>
                <Select 
                  value={formData.category} 
                  onChange={(e) => setFormData(prev => ({ ...prev, category: e.target.value }))}
                  options={[
                    { value: "", label: categoriesLoading ? "Chargement..." : "Sélectionner une catégorie", disabled: true },
                    ...categories.map((c) => ({ value: c.id, label: c.nom }))
                  ]}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  La catégorie détermine les filtres disponibles.
                </p>
              </div>

              <div className="space-y-2">
                <Label>Étiquettes (Tags)</Label>
                <Input placeholder="Ajouter des tags..." disabled />
                <p className="text-xs text-muted-foreground">Fonctionnalité à venir</p>
              </div>
            </div>
          </Card>

        </div>
      </div>
    </form>
  );
}
