using productapi.Models;

namespace productapi.Data;

// Keeps the products in memory, starting with five seed products.
// Changes are lost when the app stops.
public class InMemoryProductRepository : IProductRepository
{
    private readonly Lock _lock = new();
    private readonly List<Product> _products =
    [
        new(1, "MUG-001", "Coffee mug", "Ceramic mug, 350 ml.", 9.99m),
        new(2, "TEE-001", "T-shirt", "Cotton T-shirt with the store logo.", 19.99m),
        new(3, "CAP-001", "Baseball cap", "Adjustable cotton cap, one size.", 14.50m),
        new(4, "BAG-001", "Tote bag", "Reusable canvas tote bag.", 12.00m),
        new(5, "BTL-001", "Water bottle", "Stainless steel bottle, 500 ml.", 24.95m),
    ];
    private int _nextId = 6;

    public IReadOnlyList<Product> GetAll()
    {
        lock (_lock) return _products.ToList();
    }

    public Product? GetById(int id)
    {
        lock (_lock) return _products.FirstOrDefault(p => p.Id == id);
    }

    public bool SkuExists(string sku, int? exceptId = null)
    {
        lock (_lock)
        {
            return _products.Any(p => p.Id != exceptId &&
                string.Equals(p.Sku, sku, StringComparison.OrdinalIgnoreCase));
        }
    }

    public Product Add(ProductInput input)
    {
        lock (_lock)
        {
            var product = new Product(_nextId++, input.Sku, input.Name, input.Description, input.Price);
            _products.Add(product);
            return product;
        }
    }

    public bool Update(int id, ProductInput input)
    {
        lock (_lock)
        {
            var index = _products.FindIndex(p => p.Id == id);
            if (index < 0) return false;
            _products[index] = new Product(id, input.Sku, input.Name, input.Description, input.Price);
            return true;
        }
    }

    public bool Delete(int id)
    {
        lock (_lock) return _products.RemoveAll(p => p.Id == id) > 0;
    }
}
