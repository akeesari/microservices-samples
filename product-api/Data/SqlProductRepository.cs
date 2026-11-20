using Microsoft.EntityFrameworkCore;
using productapi.Models;

namespace productapi.Data;

// Keeps the products in the Product API's SQL Server database, through EF Core.
// Reads use AsNoTracking: the API only returns the rows, so EF Core doesn't
// need to watch them for changes.
public class SqlProductRepository(ProductDbContext db) : IProductRepository
{
    public IReadOnlyList<Product> GetAll() =>
        db.Products.AsNoTracking().OrderBy(p => p.Id).ToList();

    public Product? GetById(int id) =>
        db.Products.AsNoTracking().FirstOrDefault(p => p.Id == id);

    // The database compares SKUs without regard to case, like the in-memory version.
    public bool SkuExists(string sku, int? exceptId = null) =>
        db.Products.Any(p => p.Sku == sku && p.Id != exceptId);

    public Product Add(ProductInput input)
    {
        var product = new Product(0, input.Sku, input.Name, input.Description, input.Price);
        db.Products.Add(product);
        db.SaveChanges(); // SQL Server assigns the id, and EF Core copies it into product
        return product;
    }

    // ExecuteUpdate and ExecuteDelete run one SQL statement each and
    // return the number of rows they changed.
    public bool Update(int id, ProductInput input) =>
        db.Products.Where(p => p.Id == id).ExecuteUpdate(set => set
            .SetProperty(p => p.Sku, input.Sku)
            .SetProperty(p => p.Name, input.Name)
            .SetProperty(p => p.Description, input.Description)
            .SetProperty(p => p.Price, input.Price)) > 0;

    public bool Delete(int id) =>
        db.Products.Where(p => p.Id == id).ExecuteDelete() > 0;
}
