using System.ComponentModel.DataAnnotations;

namespace productapi.Models;

// A product in the store's catalog: the JSON the API returns.
public record Product(int Id, string Sku, string Name, string Description, decimal Price);

// The body of POST and PUT requests. The API assigns the id itself.
public class ProductInput
{
    [Required, StringLength(32)]
    public string Sku { get; set; } = string.Empty;

    [Required, StringLength(100)]
    public string Name { get; set; } = string.Empty;

    [StringLength(500)]
    public string Description { get; set; } = string.Empty;

    [Range(0.01, 99_999_999.99)]
    public decimal Price { get; set; }
}
