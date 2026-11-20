using System.ComponentModel.DataAnnotations;

namespace admin.Models;

// A product as the Product API describes it.
public record Product(int Id, string Sku, string Name, string Description, decimal Price);

// The "New product" form. The rules match the Product API's own, so most
// mistakes are caught before the request is sent; the API still checks again.
public class ProductInput
{
    [Required, StringLength(32), Display(Name = "SKU")]
    public string Sku { get; set; } = string.Empty;

    [Required, StringLength(100)]
    public string Name { get; set; } = string.Empty;

    // Optional: string? because MVC treats a non-nullable string as required
    [StringLength(500)]
    public string? Description { get; set; }

    [Range(0.01, 99_999_999.99)]
    public decimal Price { get; set; }
}

// The home page: the products, or an error banner when the Product API is down.
public record ProductListPage(IReadOnlyList<Product> Products, bool ApiUnavailable);
